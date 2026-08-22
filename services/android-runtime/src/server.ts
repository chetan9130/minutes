import express from "express";
import http from "http";
import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createWriteStream } from "fs";
import { config } from "./utils/config";
import { logger } from "./logs";
import { checkAndroidSdk, acceptLicenses, listInstalledPackages, installPackage, removePackage } from "./sdk";
import { startAdbServer, listDevices, getDeviceInfo, installApk, launchApp } from "./adb";
import { setupWebSocketServer } from "./websocket";
import { queueBuild, cancelBuild } from "./build";
import { startEmulator, stopEmulator, createAvd, deleteAvd, wipeAvdData, listAvds } from "./emulator";
import { getStorageDownloadUrl } from "./storage";
import { ConvexHttpClient } from "convex/browser";
import type { AndroidBuildId, AndroidBuildType, ProjectId, StorageId } from "./types";

const app = express();
app.use(express.json());

// Allow cross-origin requests from the Next.js dev server
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const client = new ConvexHttpClient(config.convexUrl);

interface AndroidBuildDoc {
  _id: AndroidBuildId;
  projectId: ProjectId;
  buildType: AndroidBuildType;
  status?: string;
  storageId?: StorageId;
  artifactUrl?: string;
}

interface AndroidConfigDoc {
  packageName?: string;
}

// ─── Health Check ────────────────────────────────────────────────────────────
app.get("/health", async (req, res) => {
  const sdkOk = await checkAndroidSdk();
  const devices = await listDevices().catch(() => []);
  res.json({
    status: "healthy",
    sdk: sdkOk ? "verified" : "missing",
    androidHome: config.androidHome,
    connectedDevices: devices.length,
    timestamp: Date.now(),
  });
});

// ─── Build Endpoints ─────────────────────────────────────────────────────────
app.post("/build", async (req, res) => {
  const { projectId, buildId, buildType } = req.body;
  if (!projectId || !buildId) {
    return res.status(400).json({ error: "Missing projectId or buildId" });
  }

  try {
    const build = (await client.query("android:getBuildById" as any, {
      internalKey: config.convexInternalKey,
      buildId,
    })) as AndroidBuildDoc;

    if (!build || build.projectId !== projectId) {
      return res.status(400).json({ error: "Build does not belong to the requested project." });
    }

    const result = await queueBuild(build.projectId, build._id, build.buildType);
    if (!result.success && result.statusCode) {
      return res.status(result.statusCode).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/cancel", async (req, res) => {
  const { buildId } = req.body;
  if (!buildId) {
    return res.status(400).json({ error: "Missing buildId" });
  }

  try {
    const build = (await client.query("android:getBuildById" as any, {
      internalKey: config.convexInternalKey,
      buildId,
    })) as AndroidBuildDoc;
    const success = await cancelBuild(build._id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SDK Manager Endpoints ────────────────────────────────────────────────────
app.get("/sdk", async (req, res) => {
  try {
    const packages = await listInstalledPackages();
    res.json({ packages });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/sdk/install", async (req, res) => {
  const { packageId } = req.body;
  if (!packageId) {
    return res.status(400).json({ error: "Missing packageId (e.g. 'platforms;android-34')" });
  }
  try {
    await installPackage(packageId);
    res.json({ success: true, message: `Package '${packageId}' installed.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/sdk/remove", async (req, res) => {
  const { packageId } = req.body;
  if (!packageId) {
    return res.status(400).json({ error: "Missing packageId" });
  }
  try {
    await removePackage(packageId);
    res.json({ success: true, message: `Package '${packageId}' removed.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Emulator Endpoints ───────────────────────────────────────────────────────
app.post("/emulator/start", async (req, res) => {
  const { projectId, sessionId, emulatorType, androidVersion } = req.body;
  if (!projectId || !sessionId) {
    return res.status(400).json({ error: "Missing projectId or sessionId" });
  }

  try {
    // Run async so start doesn't block Express response (emulator takes ~10-20s to boot)
    startEmulator(projectId, sessionId, emulatorType || "Pixel 8 Pro", androidVersion || "Android 14")
      .catch((err) => logger.error("Async emulator boot failed", err));
    
    res.json({ success: true, message: "Emulator boot sequence started." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/emulator/stop", async (req, res) => {
  try {
    await stopEmulator();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/emulator/create", async (req, res) => {
  const { avdName, apiLevel, deviceProfile } = req.body;
  if (!avdName || !apiLevel) {
    return res.status(400).json({ error: "Missing avdName or apiLevel" });
  }
  try {
    await createAvd(avdName, apiLevel, deviceProfile || "pixel_8");
    res.json({ success: true, message: `AVD '${avdName}' created.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/emulator/:avdName", async (req, res) => {
  const { avdName } = req.params;
  try {
    await deleteAvd(avdName);
    res.json({ success: true, message: `AVD '${avdName}' deleted.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/emulator/wipe-data", async (req, res) => {
  const { avdName } = req.body;
  if (!avdName) return res.status(400).json({ error: "Missing avdName" });
  try {
    await wipeAvdData(avdName);
    res.json({ success: true, message: `AVD '${avdName}' data wiped.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/emulator/list", async (req, res) => {
  try {
    const avds = await listAvds();
    res.json({ avds });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/emulator/install", async (req, res) => {
  let currentStep = "Initializing";
  let apkPath: string | null = null;

  const logStep = (step: string, message: string, data?: Record<string, unknown>) => {
    currentStep = step;
    if (data) {
      logger.info(JSON.stringify({ step, message, ...data }));
    } else {
      logger.info(`${step} - ${message}`);
    }
  };

  const fail = (message: string, details?: Record<string, unknown>): never => {
    const error = new Error(message);
    (error as Error & { details?: Record<string, unknown> }).details = details;
    throw error;
  };

  const cleanupApk = () => {
    if (!apkPath || !fs.existsSync(apkPath)) return;
    try {
      fs.unlinkSync(apkPath);
      logger.info(JSON.stringify({ step: currentStep, message: "Temporary APK cleaned up", apkPath }));
    } catch (cleanupErr) {
      logger.warn(JSON.stringify({ step: currentStep, message: "Failed to clean up temporary APK", apkPath }), cleanupErr);
    }
  };

  try {
    logStep("STEP 1", "Request received", { body: req.body });

    const {
      buildId,
      projectId,
      packageName: packageNameOverride,
      deviceId: preferredDeviceId,
    } = req.body as {
      buildId?: string;
      projectId?: string;
      packageName?: string;
      deviceId?: string;
    };

    logger.info(JSON.stringify({
      buildId,
      projectId,
      packageName: packageNameOverride,
      preferredDeviceId,
    }));

    if (!buildId) {
      fail("Missing required field: buildId", { body: req.body });
    }
    if (!projectId) {
      fail("Missing required field: projectId", { body: req.body });
    }

    logStep("Fetching build", "STEP 2 - Fetching build", { buildId, projectId });
    const build = (await client.query("android:getBuildById" as any, {
      internalKey: config.convexInternalKey,
      buildId,
    })) as AndroidBuildDoc | null;

    logStep("Verifying build", "STEP 2A - Verifying build exists", {
      buildExists: Boolean(build),
      build,
    });

    if (!build) {
      const error = new Error("Build not found");
      (error as Error & { details?: Record<string, unknown> }).details = { buildId, projectId };
      throw error;
    }
    const verifiedBuild = build;

    if (verifiedBuild.projectId !== projectId) {
      fail("Build does not belong to the requested project", {
        buildId,
        requestedProjectId: projectId,
        buildProjectId: verifiedBuild.projectId,
      });
    }

    if (verifiedBuild.status && verifiedBuild.status !== "completed") {
      fail("Build is not completed yet", {
        buildId,
        status: verifiedBuild.status,
      });
    }

    logStep("Verifying storageId", "STEP 2B - Verifying storageId exists", {
      storageIdExists: Boolean(verifiedBuild.storageId),
      storageId: verifiedBuild.storageId ?? null,
      artifactUrl: verifiedBuild.artifactUrl ?? null,
    });

    if (!verifiedBuild.storageId) {
      const error = new Error("Build has no storageId; artifact was never uploaded");
      (error as Error & { details?: Record<string, unknown> }).details = {
        buildId,
        artifactUrl: verifiedBuild.artifactUrl ?? null,
      };
      throw error;
    }
    const storageId = verifiedBuild.storageId;

    logStep("Resolving download URL", "STEP 3 - Resolving signed download URL", {
      storageId,
      artifactUrl: verifiedBuild.artifactUrl ?? null,
    });
    const artifactUrl = await getStorageDownloadUrl(storageId);

    logStep("Verifying artifactUrl", "STEP 3A - Verifying artifactUrl exists", {
      artifactUrl,
      artifactUrlExists: Boolean(artifactUrl),
    });

    if (!artifactUrl) {
      fail("Convex returned an empty APK download URL", {
        buildId,
        storageId,
      });
    }

    logger.info("Downloading APK for installation", { buildId, storageId, artifactUrl });
    logStep("Downloading APK", "STEP 4 - Downloading APK", { artifactUrl });
    const response = await fetch(artifactUrl);

    const responseHeaders = Object.fromEntries(response.headers);
    logger.info("APK download response headers", {
      url: artifactUrl,
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });

    if (!response.ok) {
      const body = await response.text().catch((bodyErr) => `Unable to read response body: ${bodyErr}`);
      logger.error("APK download failed", {
        url: artifactUrl,
        storageId,
        buildId,
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        body,
      });

      return res.status(500).json({
        success: false,
        step: "Download APK",
        message: `APK download failed with HTTP ${response.status}`,
        url: artifactUrl,
        storageId,
        buildId,
        status: response.status,
        headers: responseHeaders,
        body,
      });
    }

    if (!response.body) {
      fail("APK download response had no body", { url: artifactUrl, status: response.status });
    }

    const tempApkDir = path.join(config.workspaceDir, "temp-apks");
    logStep("Saving APK", "STEP 4B - Ensuring temporary APK directory exists", { tempApkDir });
    if (!fs.existsSync(tempApkDir)) {
      fs.mkdirSync(tempApkDir, { recursive: true });
      logger.info(JSON.stringify({ tempApkDir, created: true }));
    }

    apkPath = path.join(tempApkDir, `${buildId}.apk`);
    logStep("Saving APK", "STEP 4C - APK path resolved", { apkPath });

    if (fs.existsSync(apkPath)) {
      logger.info(JSON.stringify({ apkPath, message: "Existing APK found; removing before download" }));
      fs.unlinkSync(apkPath);
    }

    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(apkPath));

    const apkSizeBytes = fs.existsSync(apkPath) ? fs.statSync(apkPath).size : 0;
    logger.info("APK downloaded", { apkPath, apkSizeBytes });
    logStep("Downloaded APK", "STEP 5 - APK downloaded", { apkPath, apkSizeBytes });

    const apkExists = fs.existsSync(apkPath);
    logStep("Verifying APK path", "STEP 6 - APK path exists", { apkPath, apkExists });
    if (!apkExists) {
      fail("APK path does not exist after download", { apkPath });
    }

    logStep("Verifying APK file", "STEP 7 - APK exists", { apkPath, exists: apkExists });
    const apkStats = fs.statSync(apkPath);

    logStep("Verifying APK size", "STEP 8 - APK size", { apkPath, apkSizeBytes: apkStats.size });
    if (apkStats.size <= 0) {
      fail("Downloaded APK is empty", { apkPath, apkSizeBytes: apkStats.size });
    }

    logStep("Listing devices", "STEP 9 - Listing adb devices");
    const devices = await listDevices();
    logger.info(JSON.stringify(devices));
    logStep("Verifying emulator", "STEP 9A - Verifying emulator/device exists", {
      devices,
      emulatorExists: devices.some((device) => device.id.startsWith("emulator-")),
      preferredDeviceId,
    });

    if (devices.length === 0) {
      fail("No ADB devices connected", { devices });
    }

    const targetDevice =
      (preferredDeviceId ? devices.find((device) => device.id === preferredDeviceId) : undefined) ??
      devices.find((device) => device.id.startsWith("emulator-")) ??
      devices[0];

    if (!targetDevice) {
      fail("No suitable emulator/device found", { devices, preferredDeviceId });
    }

    logStep("Installing APK", "STEP 10 - Installing APK", {
      deviceId: targetDevice.id,
      deviceType: targetDevice.type,
      apkPath,
    });
    const installOutput = await installApk(targetDevice.id, apkPath);
    logStep("Installing APK", "STEP 10A - adb install succeeded", {
      deviceId: targetDevice.id,
      output: installOutput,
    });

    logStep("Resolving package name", "STEP 10B - Resolving package name", {
      packageNameOverride,
    });
    let packageName = packageNameOverride;
    if (!packageName) {
      const androidConfig = (await client.query("android:getAndroidConfig" as any, {
        internalKey: config.convexInternalKey,
        projectId,
      })) as AndroidConfigDoc | null;
      packageName = androidConfig?.packageName;
      logger.info(JSON.stringify({ androidConfigExists: Boolean(androidConfig), packageName: packageName ?? null }));
    }

    if (!packageName) {
      packageName = "com.example.app";
      logger.info(JSON.stringify({ message: "Using fallback package name", packageName }));
    }

    logStep("Launching app", "STEP 11 - Launching app", {
      deviceId: targetDevice.id,
      packageName,
      mainActivity: ".MainActivity",
    });
    const launchOutput = await launchApp(targetDevice.id, packageName, ".MainActivity");
    logStep("Launching app", "STEP 11A - launchApp succeeded", {
      deviceId: targetDevice.id,
      packageName,
      output: launchOutput,
    });

    const installedApkPath = apkPath;
    cleanupApk();
    apkPath = null;

    logStep("Completed", "STEP 12 - Completed", {
      buildId,
      projectId,
      deviceId: targetDevice.id,
      packageName,
      apkSizeBytes: apkStats.size,
      storageId,
    });

    return res.json({
      success: true,
      message: `Package ${packageName} installed and launched on ${targetDevice.id}.`,
      deviceId: targetDevice.id,
      packageName,
      apkPath: installedApkPath,
      apkSizeBytes: apkStats.size,
      storageId,
      downloadUrl: artifactUrl,
      step: currentStep,
      installOutput,
      launchOutput,
    });
  } catch (err: any) {
    cleanupApk();

    console.error("================================");
    console.error("EMULATOR INSTALL FAILED");
    console.error("Step:", currentStep);
    console.error("Message:", err?.message);
    console.error("Stack:", err?.stack);
    console.error("Cause:", err?.cause);
    console.error("Details:", err?.details);
    console.error("================================");

    logger.error("Install failed", err);
    return res.status(500).json({
      success: false,
      step: currentStep,
      message: err?.message ?? "Unexpected install failure",
      error: err?.message ?? "Unexpected install failure",
      stack: err?.stack,
      cause: err?.cause ?? null,
      details: err?.details ?? null,
    });
  }
});

// ─── Input & Control Endpoints ────────────────────────────────────────────────
app.post("/emulator/input", async (req, res) => {
  const { action, x, y, x2, y2, text, keyCode, deviceId } = req.body;
  const devices = await listDevices();
  const targetId = deviceId || devices[0]?.id;

  if (!targetId) {
    return res.status(400).json({ error: "No active device or emulator found." });
  }

  try {
    const { injectTouch, injectSwipe, injectText, injectKeyEvent } = await import("./adb");
    if (action === "tap") {
      await injectTouch(targetId, x, y);
    } else if (action === "swipe") {
      await injectSwipe(targetId, x, y, x2, y2);
    } else if (action === "text") {
      await injectText(targetId, text);
    } else if (action === "keyevent") {
      await injectKeyEvent(targetId, keyCode);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/emulator/screenshot", async (req, res) => {
  try {
    const { getScreenshot } = await import("./adb");
    const devices = await listDevices();
    const targetId = (req.query.deviceId as string) || devices[0]?.id;

    if (!targetId) {
      return res.status(400).json({ error: "No active device or emulator found." });
    }

    const pngBuffer = await getScreenshot(targetId);
    res.setHeader("Content-Type", "image/png");
    res.send(pngBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/emulator/screenrecord", async (req, res) => {
  const { deviceId, durationSeconds } = req.body;
  try {
    const { recordScreen } = await import("./adb");
    const devices = await listDevices();
    const targetId = deviceId || devices[0]?.id;

    if (!targetId) {
      return res.status(400).json({ error: "No active device or emulator found." });
    }

    const output = await recordScreen(targetId, durationSeconds || 10);
    res.json({ success: true, message: output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/emulator/file/list", async (req, res) => {
  const remoteDir = (req.query.dir as string) || "/sdcard";
  const deviceId = req.query.deviceId as string;
  try {
    const { listDirectory } = await import("./adb");
    const devices = await listDevices();
    const targetId = deviceId || devices[0]?.id;

    if (!targetId) {
      return res.status(400).json({ error: "No active device or emulator found." });
    }

    const files = await listDirectory(targetId, remoteDir);
    res.json({ success: true, path: remoteDir, files });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Device Endpoints ─────────────────────────────────────────────────────────
app.get("/devices", async (req, res) => {
  try {
    const devices = await listDevices();
    const result = [];
    for (const d of devices) {
      const info = await getDeviceInfo(d.id);
      if (info) result.push(info);
    }
    res.json({ devices: result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Gradle Task Endpoints ────────────────────────────────────────────────────
app.get("/android/tasks", (req, res) => {
  res.json({
    tasks: [
      { name: "assembleDebug", description: "Build debug APK" },
      { name: "assembleRelease", description: "Build release APK" },
      { name: "bundleRelease", description: "Build release AAB" },
      { name: "clean", description: "Clean build outputs" },
      { name: "test", description: "Run unit tests" },
      { name: "connectedAndroidTest", description: "Run instrumented tests on device" },
      { name: "lint", description: "Run Android Lint checks" },
    ],
  });
});

// ─── HTTP Server + WebSocket Setup ────────────────────────────────────────────
const server = http.createServer(app);
setupWebSocketServer(server);

// ─── Boot Sequence ────────────────────────────────────────────────────────────
async function startServer() {
  // 1. Verify Android SDK presence (non-blocking check)
  const sdkOk = await checkAndroidSdk();
  if (sdkOk) {
    try {
      await acceptLicenses();
    } catch {
      // Ignore license accept failures — entrypoint handles this
    }
  } else {
    logger.warn(
      "Android SDK not found. Builds and emulator will be unavailable until the SDK is initialized (first container boot may still be running)."
    );
  }

  // 2. Bind HTTP server — bind to 0.0.0.0 to be reachable inside Docker networks
  server.listen(config.port, "0.0.0.0", () => {
    logger.info(`Android Runtime Service listening on 0.0.0.0:${config.port}`);
  });

  // 3. Start ADB daemon after the server is up (non-blocking)
  startAdbServer().catch((err) => {
    logger.warn("ADB server startup failed (non-fatal). ADB commands may be unavailable.", err);
  });
}

startServer().catch((err) => {
  logger.error("Server startup failed", err);
  process.exit(1);
});
