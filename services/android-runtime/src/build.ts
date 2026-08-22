import { syncProjectFiles, findBuiltApk, uploadArtifact } from "./storage";
import { runGradleTask } from "./gradle";
import { updateBuildStatus, appendBuildLog, logger } from "./logs";
import path from "path";
import fs from "fs";
import { config } from "./utils/config";
import { BuildAlreadyRunningError, workspaceBuildManager } from "./build-manager";
import type { AndroidBuildId, AndroidBuildType, ProjectId } from "./types";

// Active workspaces
const activeBuilds = new Map<AndroidBuildId, { projectId: ProjectId; projectPath: string; startTime: number }>();

export async function queueBuild(
  projectId: ProjectId,
  buildId: AndroidBuildId,
  buildType: AndroidBuildType
): Promise<{ success: boolean; message: string; statusCode?: number }> {
  const projectPath = path.join(config.workspaceDir, projectId);
  
  if (activeBuilds.has(buildId)) {
    return { success: false, message: "Build already in progress.", statusCode: 409 };
  }
  

  if (workspaceBuildManager.isBuilding(projectId)) {
    return {
      success: false,
      message: `Build already running for workspace '${projectId}'.`,
      statusCode: 409,
    };
  }

  try {
    await workspaceBuildManager.acquire(projectId, buildId, projectPath);
  } catch (err: any) {
    if (err instanceof BuildAlreadyRunningError) {
      return { success: false, message: err.message, statusCode: err.statusCode };
    }
    throw err;
  }

  activeBuilds.set(buildId, { projectId, projectPath, startTime: Date.now() });

  // Run build process asynchronously
  runBuildAsync(projectId, buildId, buildType, projectPath)
    .catch((err) => {
      logger.error(`Async build failed for ${buildId}`, err);
    });

  return { success: true, message: "Compilation queued successfully." };
}

async function runBuildAsync(
  projectId: ProjectId,
  buildId: AndroidBuildId,
  buildType: AndroidBuildType,
  projectPath: string
) {
  const buildInfo = activeBuilds.get(buildId);
  if (!buildInfo) return;

  const startTime = buildInfo.startTime;

  try {
    await workspaceBuildManager.terminateOrphanedGradleProcesses(projectId, projectPath, buildId);

    // 1. Update Status to building
    await updateBuildStatus(buildId, "building");
    await appendBuildLog(buildId, "> Preparing Workspace...");

    // 2. Download and recreate project files from Convex
    await syncProjectFiles(projectId, projectPath);
    await appendBuildLog(buildId, "> Workspace files synchronized successfully.");

    // 3. Resolve gradle task
    let gradleTask = "assembleDebug";
    if (buildType === "release_apk") {
      gradleTask = "assembleRelease";
    } else if (buildType === "aab") {
      gradleTask = "bundleRelease";
    }

    // 4. Execute Gradle task with dynamic Android project discovery
    const buildResult = await runGradleTask(projectPath, buildId, gradleTask, projectId);
    const androidRoot = buildResult.androidRoot;

    // 5. Scan for generated APK/AAB in detected Android root
    await appendBuildLog(buildId, "> Scanning compilation output directories...");
    const apkPath = findBuiltApk(androidRoot, buildType) || findBuiltApk(projectPath, buildType);
    
    if (!apkPath || !fs.existsSync(apkPath)) {
      throw new Error(`Build finished but output binary package could not be resolved at expected paths in '${androidRoot}'.`);
    }

    const fileExtension = path.extname(apkPath);
    const contentType = fileExtension === ".aab" ? "application/octet-stream" : "application/vnd.android.package-archive";
    
    await appendBuildLog(buildId, `> Uploading built package: ${path.basename(apkPath)}`);

    // 6. Upload compiled binary to Convex storage
    const uploadResult = await uploadArtifact(apkPath, contentType);

    const duration = Date.now() - startTime;

    await appendBuildLog(buildId, `\nBUILD SUCCESSFUL in ${Math.round(duration / 1000)}s\nApk binary produced and signed successfully.`);

    // 7. Complete build status in Convex
    await updateBuildStatus(buildId, "completed", {
      storageId: uploadResult.storageId,
      artifactUrl: uploadResult.downloadUrl,
      duration,
    });

  } catch (err: any) {
    logger.error(`Build ${buildId} failed`, err);
    
    const duration = Date.now() - startTime;
    await appendBuildLog(buildId, `\nBUILD FAILED: ${err.message}`);
    await updateBuildStatus(buildId, "failed", {
      error: err.message,
      duration,
    });
  } finally {
    activeBuilds.delete(buildId);
    workspaceBuildManager.release(projectId);
    
    // Clean up temporary workspace files
    try {
      if (fs.existsSync(projectPath)) {
        fs.rmSync(projectPath, { recursive: true, force: true });
        logger.info(`Cleaned up temporary workspace path: ${projectPath}`);
      }
    } catch (cleanErr) {
      logger.warn(`Failed to clean temporary workspace path: ${projectPath}`, cleanErr);
    }
  }
}

export async function cancelBuild(buildId: AndroidBuildId): Promise<boolean> {
  const buildInfo = activeBuilds.get(buildId);
  if (!buildInfo) return false;

  logger.info(`Cancelling build ${buildId}`);
  await workspaceBuildManager.cancelActiveBuild(buildInfo.projectId);
  
  await updateBuildStatus(buildId, "cancelled", {
    error: "Build cancelled by user request.",
  });
  
  activeBuilds.delete(buildId);
  workspaceBuildManager.release(buildInfo.projectId);
  return true;
}
