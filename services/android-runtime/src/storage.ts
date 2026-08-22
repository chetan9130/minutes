import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createWriteStream } from "fs";
import { ConvexHttpClient } from "convex/browser";
import fs from "fs";
import path from "path";
import { config } from "./utils/config";
import { logger } from "./logs";
import type { ProjectId, StorageId } from "./types";

const client = new ConvexHttpClient(config.convexUrl);

interface ConvexFile {
  _id: string;
  projectId: ProjectId;
  parentId?: string;
  name: string;
  type: "file" | "folder";
  content?: string;
  storageId?: StorageId;
}

interface StorageDownloadResult {
  exists: boolean;
  url: string | null;
}

/** Resolve a signed Convex Storage download URL and verify the object exists. */
export async function getStorageDownloadUrl(storageId: StorageId): Promise<string> {
  logger.info(`Storage ID: ${storageId}`);

  let result: StorageDownloadResult | null = null;

  try {
    result = (await client.query("system:getDownloadUrl" as any, {
      internalKey: config.convexInternalKey,
      storageId,
    })) as StorageDownloadResult;
  } catch (err) {
    logger.warn(
      "system:getDownloadUrl query failed — falling back to system:getStorageUrl. Deploy latest Convex functions if this persists.",
      err
    );
  }

  if (result?.exists === false) {
    throw new Error(`Storage object not found in Convex _storage table for storageId: ${storageId}`);
  }

  let downloadUrl = result?.url ?? null;

  if (!downloadUrl) {
    downloadUrl = (await client.query("system:getStorageUrl" as any, {
      internalKey: config.convexInternalKey,
      storageId,
    })) as string | null;
  }

  if (!downloadUrl) {
    throw new Error(`Convex returned no signed download URL for storageId: ${storageId}`);
  }

  logger.info(`Download URL: ${downloadUrl}`);
  return downloadUrl;
}

/** Download a Convex Storage object to a local file with detailed logging (streaming). */
export async function downloadStorageFile(
  storageId: StorageId,
  destPath: string,
  label?: string
): Promise<{ bytesWritten: number; downloadUrl: string }> {
  const downloadUrl = await getStorageDownloadUrl(storageId);

  logger.info(`Downloading ${label ?? "file"} from Convex Storage`);
  const res = await fetch(downloadUrl);
  logger.info(`HTTP status: ${res.status}`);

  if (!res.ok) {
    const body = await res.text().catch(() => "(unable to read response body)");
    logger.error(`Download failed for storageId=${storageId}. Response body: ${body}`);
    throw new Error(`HTTP error downloading ${label ?? "file"}: ${res.status}`);
  }

  if (!res.body) {
    throw new Error(`Download response had no body for storageId: ${storageId}`);
  }

  await pipeline(
    Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
    createWriteStream(destPath)
  );

  const bytesWritten = fs.statSync(destPath).size;
  logger.info(`Downloaded ${label ?? "file"} to ${destPath} (${bytesWritten} bytes)`);
  return { bytesWritten, downloadUrl };
}

export async function syncProjectFiles(projectId: ProjectId, targetDir: string): Promise<void> {
  logger.info(`Syncing files for project ${projectId} to ${targetDir}`);

  // Ensure fresh target directory
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
  fs.mkdirSync(targetDir, { recursive: true });

  // Fetch project files from Convex
  const files = (await client.query("system:getProjectFiles" as any, {
    internalKey: config.convexInternalKey,
    projectId,
  })) as ConvexFile[];

  logger.info(`Fetched ${files.length} project elements from database.`);

  const fileMap = new Map<string, ConvexFile>();
  for (const file of files) {
    fileMap.set(file._id, file);
  }

  // Helper to build full path of a file
  const getRelativePath = (file: ConvexFile): string => {
    const parts: string[] = [file.name];
    let current = file;
    while (current.parentId) {
      const parent = fileMap.get(current.parentId);
      if (!parent) break;
      parts.unshift(parent.name);
      current = parent;
    }
    return path.join(...parts);
  };

  // ── DEBUG: Resource diagnostics ──────────────────────────────────────────
  const fileDocs = files.filter((f) => f.type === "file");
  const folderDocs = files.filter((f) => f.type === "folder");

  logger.info(`[DEBUG] Total elements: ${files.length} (${fileDocs.length} files, ${folderDocs.length} folders)`);

  const mipmapFiles = fileDocs.filter((f) => {
    const rel = getRelativePath(f);
    return rel.includes("mipmap");
  });
  logger.info(`[DEBUG] Mipmap resources (${mipmapFiles.length}):`);
  for (const mf of mipmapFiles) {
    logger.info(`[DEBUG]   ${getRelativePath(mf)} | storageId=${mf.storageId ?? "none"} | hasContent=${!!mf.content}`);
  }

  const launcherFiles = fileDocs.filter((f) =>
    f.name.includes("ic_launcher")
  );
  logger.info(`[DEBUG] Launcher icon files (${launcherFiles.length}):`);
  for (const lf of launcherFiles) {
    logger.info(`[DEBUG]   ${getRelativePath(lf)} | storageId=${lf.storageId ?? "none"} | hasContent=${!!lf.content}`);
  }

  const binaryFiles = fileDocs.filter((f) => !!f.storageId);
  logger.info(`[DEBUG] Binary files with storageId (${binaryFiles.length}):`);
  for (const bf of binaryFiles) {
    logger.info(`[DEBUG]   ${getRelativePath(bf)} | storageId=${bf.storageId}`);
  }

  // Check for expected launcher resources
  const expectedLauncherPaths = [
    "mipmap-anydpi-v26/ic_launcher.xml",
    "mipmap-anydpi-v26/ic_launcher_round.xml",
    "drawable/ic_launcher_foreground.xml",
    "values/colors.xml",
  ];
  const allRelPaths = fileDocs.map((f) => getRelativePath(f));
  const missing = expectedLauncherPaths.filter(
    (expected) => !allRelPaths.some((rel) => rel.replace(/\\/g, "/").includes(expected))
  );
  if (missing.length > 0) {
    logger.warn(`[DEBUG] MISSING expected launcher resources (${missing.length}):`);
    for (const m of missing) {
      logger.warn(`[DEBUG]   ✘ ${m}`);
    }
  } else {
    logger.info(`[DEBUG] ✔ All expected launcher resources present.`);
  }
  // ── END DEBUG ────────────────────────────────────────────────────────────

  // Re-create folders first
  const folders = files.filter((f) => f.type === "folder");
  for (const folder of folders) {
    const relPath = getRelativePath(folder);
    const fullPath = path.join(targetDir, relPath);
    fs.mkdirSync(fullPath, { recursive: true });
  }

  // Write files
  for (const fileDoc of fileDocs) {
    const relPath = getRelativePath(fileDoc);
    const fullPath = path.join(targetDir, relPath);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fileDoc.storageId) {
      try {
        await downloadStorageFile(fileDoc.storageId, fullPath, fileDoc.name);
      } catch (err) {
        logger.error(`Failed to download binary file ${fileDoc.name}`, err);
      }
    } else {
      // Write text file
      fs.writeFileSync(fullPath, fileDoc.content || "");
    }
  }

  logger.info("Project workspace synchronized successfully.");
}

export async function uploadArtifact(
  localFilePath: string,
  contentType: string
): Promise<{ storageId: StorageId; downloadUrl: string }> {
  logger.info(`Uploading artifact: ${localFilePath}`);

  if (!fs.existsSync(localFilePath)) {
    throw new Error(`File to upload not found: ${localFilePath}`);
  }

  const uploadUrl = (await client.mutation("system:generateUploadUrl" as any, {
    internalKey: config.convexInternalKey,
  })) as string;

  logger.info("Upload URL:", uploadUrl);

  const fileData = fs.readFileSync(localFilePath);

  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Type": contentType,
    },
    body: fileData,
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "(unable to read upload response body)");
    logger.error("Convex file upload failed", {
      status: res.status,
      statusText: res.statusText,
      url: uploadUrl,
      body: bodyText,
    });
    throw new Error(`Convex file upload failed with status ${res.status}`);
  }

  const responseJson = (await res.json()) as { storageId?: StorageId };
  logger.info("Upload response:", responseJson);

  const storageId = responseJson.storageId;
  if (!storageId) {
    throw new Error("Convex upload response did not return a storageId");
  }

  logger.info("Storage ID:", storageId);

  const downloadUrl = (await client.query("system:getStorageUrl" as any, {
    internalKey: config.convexInternalKey,
    storageId,
  })) as string | null;

  logger.info("Resolved Convex storage download URL:", downloadUrl);
  if (!downloadUrl) {
    throw new Error(`Convex returned no signed download URL for storageId: ${storageId}`);
  }

  logger.info("Verifying uploaded artifact...");
  let verifyResponse = await fetch(downloadUrl, { method: "HEAD" });
  if (verifyResponse.status === 405 || verifyResponse.status === 501) {
    logger.info("HEAD not supported, falling back to GET verification");
    verifyResponse = await fetch(downloadUrl, { method: "GET" });
  }

  const verifyStatus = verifyResponse.status;
  const verifyHeaders = Object.fromEntries(verifyResponse.headers);
  const verifyBody = verifyResponse.ok
    ? null
    : await verifyResponse.text().catch(() => "(unable to read verification response body)");

  logger.info("Uploaded artifact verification result", {
    status: verifyStatus,
    url: downloadUrl,
    headers: verifyHeaders,
    body: verifyBody,
  });

  if (!verifyResponse.ok) {
    throw new Error(`Uploaded artifact verification failed with status ${verifyStatus}`);
  }

  return { storageId, downloadUrl };
}

export function findBuiltApk(targetDir: string, buildType: "debug_apk" | "release_apk" | "aab"): string | null {
  logger.info(`Searching for built artifact (${buildType}) in '${targetDir}'`);

  // Direct expected paths
  const candidateRelativePaths: string[] = [];
  if (buildType === "debug_apk") {
    candidateRelativePaths.push("app/build/outputs/apk/debug/app-debug.apk");
    candidateRelativePaths.push("build/outputs/apk/debug/app-debug.apk");
  } else if (buildType === "release_apk") {
    candidateRelativePaths.push("app/build/outputs/apk/release/app-release.apk");
    candidateRelativePaths.push("build/outputs/apk/release/app-release-unsigned.apk");
    candidateRelativePaths.push("build/outputs/apk/release/app-release.apk");
    candidateRelativePaths.push("build/outputs/apk/release/app-release-unsigned.apk");
  } else if (buildType === "aab") {
    candidateRelativePaths.push("app/build/outputs/bundle/release/app-release.aab");
    candidateRelativePaths.push("build/outputs/bundle/release/app-release.aab");
  }

  for (const relPath of candidateRelativePaths) {
    const fullPath = path.join(targetDir, relPath);
    if (fs.existsSync(fullPath)) {
      logger.info(`Found built binary at direct path: ${fullPath}`);
      return fullPath;
    }
  }

  // Recursive fallback search for any APK/AAB inside build/outputs directories
  const scanForArtifacts = (dir: string, depth = 0): string | null => {
    if (depth > 6 || !fs.existsSync(dir)) return null;

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullEntryPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          // Priority scan inside outputs directories
          if (entry.name === "node_modules" || entry.name === ".git") continue;
          const found = scanForArtifacts(fullEntryPath, depth + 1);
          if (found) return found;
        } else if (entry.isFile()) {
          if (buildType === "aab" && entry.name.endsWith(".aab")) {
            return fullEntryPath;
          } else if (buildType !== "aab" && entry.name.endsWith(".apk")) {
            if (buildType === "debug_apk" && entry.name.toLowerCase().includes("debug")) {
              return fullEntryPath;
            }
            if (buildType === "release_apk" && entry.name.toLowerCase().includes("release")) {
              return fullEntryPath;
            }
            // Fallback match any APK if buildType is unspecified
            return fullEntryPath;
          }
        }
      }
    } catch {
      // Ignore read errors
    }
    return null;
  };

  // Search inside targetDir/build and any module directory build folders
  const result = scanForArtifacts(targetDir);
  if (result) {
    logger.info(`Resolved built binary via recursive scan: ${result}`);
  } else {
    logger.warn(`No built binary matching '${buildType}' found in '${targetDir}'`);
  }
  return result;
}
