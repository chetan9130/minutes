import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createWriteStream } from "fs";
import { ConvexHttpClient } from "convex/browser";
import { config } from "./utils/config";
import { logger } from "./logs";
import { getStorageDownloadUrl } from "./storage";
import { installApk, launchApp, listDevices } from "./adb";
import type { AndroidBuildId, AndroidBuildType, ProjectId, StorageId } from "./types";

const client = new ConvexHttpClient(config.convexUrl);

export interface EmulatorInstallRequest {
  buildId?: string;
  projectId?: string;
  sessionId?: string;
  packageName?: string;
  deviceId?: string;
}

export interface EmulatorInstallResult {
  success: true;
  message: string;
  deviceId: string;
  packageName: string;
  apkPath: string;
  apkSizeBytes: number;
  storageId: string;
  downloadUrl: string;
}

export class InstallStepError extends Error {
  constructor(
    public readonly step: string,
    message: string,
    public readonly details?: Record<string, unknown>,
    cause?: unknown
  ) {
    super(message);
    this.name = "InstallStepError";
    if (cause instanceof Error && cause.stack) {
      this.stack = cause.stack;
    }
  }
}

interface AndroidBuildDoc {
  _id: AndroidBuildId;
  projectId: ProjectId;
  buildType: AndroidBuildType;
  status: string;
  storageId?: StorageId;
  artifactUrl?: string;
}

interface AndroidConfigDoc {
  packageName?: string;
}

function stepLog(step: string, message: string, data?: Record<string, unknown>) {
  const suffix = data ? ` ${JSON.stringify(data)}` : "";
  logger.info(`Step ${step}: ${message}${suffix}`);
}

function failStep(step: string, message: string, details?: Record<string, unknown>, cause?: unknown): never {
  logger.error(`Step ${step} failed: ${message}`, cause);
  throw new InstallStepError(step, message, details, cause);
}

async function streamDownloadApk(downloadUrl: string, destPath: string): Promise<number> {
  stepLog("5", "Starting streaming download", { downloadUrl, destPath });

  const res = await fetch(downloadUrl);
  stepLog("5", "Download HTTP response received", { status: res.status, statusText: res.statusText });

  if (!res.ok) {
    const body = await res.text().catch(() => "(unable to read response body)");
    failStep("5", `HTTP error downloading APK: ${res.status}`, {
      downloadUrl,
      httpStatus: res.status,
      responseBody: body.slice(0, 2000),
    });
  }

  if (!res.body) {
    failStep("5", "Download response had no body", { downloadUrl });
  }

  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(destPath));

  if (!fs.existsSync(destPath)) {
    failStep("7", "APK file missing after download", { destPath });
  }

  const apkSize = fs.statSync(destPath).size;
  stepLog("7", "APK saved", { destPath, apkSizeBytes: apkSize });

  if (apkSize <= 0) {
    failStep("8", "Downloaded APK is empty", { destPath, apkSizeBytes: apkSize });
  }

  stepLog("8", "APK size validated", { apkSizeBytes: apkSize });
  return apkSize;
}

function cleanupApk(apkPath: string | null) {
  if (!apkPath || !fs.existsSync(apkPath)) return;
  try {
    fs.unlinkSync(apkPath);
    logger.info(`Cleaned up temporary APK: ${apkPath}`);
  } catch (err) {
    logger.warn(`Failed to clean up temporary APK: ${apkPath}`, err);
  }
}

export async function runEmulatorInstall(input: EmulatorInstallRequest): Promise<EmulatorInstallResult> {
  const { buildId, projectId, packageName: packageNameOverride, deviceId: preferredDeviceId } = input;
  let apkPath: string | null = null;

  try {
    stepLog("1", "Validating request", { buildId, projectId, packageNameOverride, preferredDeviceId });

    if (!buildId) {
      failStep("1", "Missing required field: buildId");
    }
    if (!projectId) {
      failStep("1", "Missing required field: projectId");
    }

    stepLog("2", "Fetching build from Convex", { buildId, projectId });
    let build: AndroidBuildDoc;
    try {
      build = (await client.query("android:getBuildById" as any, {
        internalKey: config.convexInternalKey,
        buildId,
      })) as AndroidBuildDoc;
    } catch (err) {
      failStep("2", "Failed to fetch build from Convex", { buildId }, err);
    }

    stepLog("2", "Build fetched", {
      buildId: build._id,
      projectId: build.projectId,
      status: build.status,
      buildType: build.buildType,
      storageId: build.storageId ?? null,
      artifactUrl: build.artifactUrl ?? null,
    });

    if (!build) {
      failStep("2", "Build not found", { buildId });
    }

    if (build.projectId !== projectId) {
      failStep("2", "Build does not belong to the requested project", {
        buildId,
        requestedProjectId: projectId,
        buildProjectId: build.projectId,
      });
    }

    if (build.status !== "completed") {
      failStep("2", "Build is not completed yet", {
        buildId,
        status: build.status,
      });
    }

    stepLog("3", "Verifying artifact metadata");
    if (!build.storageId) {
      failStep("3", "Build has no storageId — artifact was never uploaded", {
        buildId,
        artifactUrl: build.artifactUrl ?? null,
      });
    }

    if (build.artifactUrl) {
      stepLog("3", "artifactUrl present (informational only — fresh signed URL will be resolved from storageId)", {
        artifactUrl: build.artifactUrl,
      });

      if (build.artifactUrl.includes("/api/storage/") && !build.artifactUrl.includes("?")) {
        stepLog("3", "artifactUrl appears to be an unsigned legacy URL and must not be used for download", {
          artifactUrl: build.artifactUrl,
        });
      }
    } else {
      stepLog("3", "artifactUrl not set on build record — will resolve download URL from storageId");
    }

    stepLog("4", "Resolving signed Convex download URL from storageId", { storageId: build.storageId });
    let downloadUrl: string;
    try {
      downloadUrl = await getStorageDownloadUrl(build.storageId);
    } catch (err) {
      failStep("4", "Failed to resolve signed download URL from Convex", { storageId: build.storageId }, err);
    }

    stepLog("4", "Signed download URL resolved", { downloadUrl, storageId: build.storageId });

    const tempApkDir = path.join(config.workspaceDir, "temp-apks");
    if (!fs.existsSync(tempApkDir)) {
      fs.mkdirSync(tempApkDir, { recursive: true });
      stepLog("6", "Created temporary APK directory", { tempApkDir });
    }

    apkPath = path.join(tempApkDir, `${buildId}.apk`);
    if (fs.existsSync(apkPath)) {
      fs.unlinkSync(apkPath);
    }

    const apkSizeBytes = await streamDownloadApk(downloadUrl, apkPath);

    stepLog("9", "Listing connected ADB devices");
    const devices = await listDevices();
    stepLog("9", "Connected devices", { devices });

    if (devices.length === 0) {
      failStep("9", "No ADB devices connected", { devices });
    }

    stepLog("10", "Selecting target emulator/device", { preferredDeviceId });
    const targetDevice =
      (preferredDeviceId ? devices.find((d) => d.id === preferredDeviceId) : undefined) ??
      devices.find((d) => d.id.startsWith("emulator-")) ??
      devices[0];

    if (!targetDevice) {
      failStep("10", "No suitable emulator/device found", { devices, preferredDeviceId });
    }

    stepLog("10", "Selected device", { deviceId: targetDevice.id, type: targetDevice.type });

    stepLog("11", "Running adb install", { deviceId: targetDevice.id, apkPath, apkSizeBytes });
    try {
      const installOutput = await installApk(targetDevice.id, apkPath);
      stepLog("11", "adb install completed", { output: installOutput });
    } catch (err) {
      failStep("11", "adb install failed", { deviceId: targetDevice.id, apkPath }, err);
    }

    stepLog("12", "Resolving package name");
    let packageName = packageNameOverride;
    if (!packageName) {
      try {
        const androidConfig = (await client.query("android:getAndroidConfig" as any, {
          internalKey: config.convexInternalKey,
          projectId,
        })) as AndroidConfigDoc;
        packageName = androidConfig?.packageName;
        stepLog("12", "Loaded package name from Android config", { packageName: packageName ?? null });
      } catch (err) {
        logger.warn("Step 12: Failed to load Android config, falling back to default package name", err);
      }
    } else {
      stepLog("12", "Using package name from request", { packageName });
    }

    if (!packageName) {
      packageName = "com.example.app";
      stepLog("12", "Using fallback package name", { packageName });
    }

    stepLog("12", "Launching application", { deviceId: targetDevice.id, packageName });
    try {
      const launchOutput = await launchApp(targetDevice.id, packageName, ".MainActivity");
      stepLog("12", "Application launched", { output: launchOutput });
    } catch (err) {
      failStep("12", "Failed to launch application after install", { deviceId: targetDevice.id, packageName }, err);
    }

    const installedApkPath = apkPath;
    cleanupApk(apkPath);
    apkPath = null;

    stepLog("13", "Install pipeline completed successfully", {
      deviceId: targetDevice.id,
      packageName,
      storageId: build.storageId,
    });

    return {
      success: true,
      message: `Package ${packageName} installed and launched on ${targetDevice.id}.`,
      deviceId: targetDevice.id,
      packageName,
      apkPath: installedApkPath,
      apkSizeBytes,
      storageId: build.storageId,
      downloadUrl,
    };
  } catch (err) {
    cleanupApk(apkPath);
    throw err;
  }
}
