import { ConvexHttpClient } from "convex/browser";
import { config } from "./utils/config";
import type { AndroidBuildId, AndroidBuildStatus, StorageId } from "./types";

const client = new ConvexHttpClient(config.convexUrl);

export const logger = {
  info: (msg: string) => console.log(`[INFO] ${new Date().toISOString()}: ${msg}`),
  warn: (msg: string, err?: any) => console.warn(`[WARN] ${new Date().toISOString()}: ${msg}`, err || ""),
  error: (msg: string, err?: any) => console.error(`[ERROR] ${new Date().toISOString()}: ${msg}`, err || ""),
  debug: (msg: string) => console.log(`[DEBUG] ${new Date().toISOString()}: ${msg}`),
};

export async function appendBuildLog(buildId: AndroidBuildId, logLine: string) {
  try {
    await client.mutation("android:appendBuildLogs" as any, {
      internalKey: config.convexInternalKey,
      buildId,
      logLine,
    });
  } catch (err) {
    logger.error(`Failed to append build log for ${buildId}`, err);
  }
}

export async function updateBuildStatus(
  buildId: AndroidBuildId,
  status: AndroidBuildStatus,
  options?: { error?: string; artifactUrl?: string; storageId?: StorageId; duration?: number }
) {
  try {
    await client.mutation("android:updateBuildStatus" as any, {
      internalKey: config.convexInternalKey,
      buildId,
      status,
      ...options,
    });
  } catch (err) {
    logger.error(`Failed to update build status for ${buildId}`, err);
  }
}

export async function appendEmulatorLog(
  projectId: string,
  sessionId: string,
  level: "verbose" | "debug" | "info" | "warning" | "error",
  tag: string,
  message: string
) {
  try {
    await client.mutation("emulator:appendEmulatorLogs" as any, {
      internalKey: config.convexInternalKey,
      projectId: projectId as any,
      sessionId,
      level,
      tag,
      message,
    });
  } catch (err) {
    logger.error(`Failed to append emulator log for session ${sessionId}`, err);
  }
}

export async function updateEmulatorStatus(
  sessionId: string,
  status: "starting" | "booting" | "running" | "stopped" | "failed",
  websocketUrl?: string
) {
  try {
    await client.mutation("emulator:updateEmulatorStatus" as any, {
      internalKey: config.convexInternalKey,
      sessionId,
      status,
      websocketUrl,
    });
  } catch (err) {
    logger.error(`Failed to update emulator status for session ${sessionId}`, err);
  }
}
