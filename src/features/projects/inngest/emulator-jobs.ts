import { inngest } from "@/inngest/client";
import { convex } from "@/lib/convex-client";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import ky from "ky";

interface EmulatorEvent {
  projectId: Id<"projects">;
  sessionId: string;
  emulatorType: string;
  androidVersion: string;
}

interface EmulatorInstallEvent {
  projectId: Id<"projects">;
  sessionId: string;
  buildId: Id<"androidBuilds">;
}

// Job 1: Start Emulator
export const startEmulator = inngest.createFunction(
  { id: "start-emulator", triggers: { event: "android/emulator.start" } },
  async ({ event, step }) => {
    const { projectId, sessionId, emulatorType, androidVersion } = event.data as EmulatorEvent;
    const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";

    // Step 1: Boot initialization log
    await step.run("init-boot", async () => {
      await convex.mutation(api.emulator.appendEmulatorLogs, {
        internalKey,
        projectId,
        sessionId,
        level: "info",
        tag: "system",
        message: `Initializing emulator container for ${emulatorType} (${androidVersion})...`,
      });
    });

    // Step 2: Trigger start on the runtime service
    await step.run("trigger-runtime-start", async () => {
      try {
        await ky.post("http://localhost:3001/emulator/start", {
          json: {
            projectId,
            sessionId,
            emulatorType,
            androidVersion,
          },
          timeout: 10000,
        });
      } catch (err: any) {
        await convex.mutation(api.emulator.updateEmulatorStatus, {
          internalKey,
          sessionId,
          status: "failed",
        });
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "error",
          tag: "system",
          message: `Runtime Service connection failed: ${err.message}`,
        });
        throw err;
      }
    });

    return { success: true };
  }
);

// Job 2: Stop Emulator
export const stopEmulator = inngest.createFunction(
  { id: "stop-emulator", triggers: { event: "android/emulator.stop" } },
  async ({ event, step }) => {
    const { projectId, sessionId } = event.data as { projectId: Id<"projects">; sessionId: string };
    const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";

    await step.run("trigger-runtime-stop", async () => {
      try {
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "info",
          tag: "system",
          message: "Sending shutdown signal to virtual device container...",
        });

        await ky.post("http://localhost:3001/emulator/stop", {
          json: { sessionId },
          timeout: 5000,
        });
      } catch (err: any) {
        // Fallback: stop locally in db
        await convex.mutation(api.emulator.updateEmulatorStatus, {
          internalKey,
          sessionId,
          status: "stopped",
        });
      }
    });

    return { success: true };
  }
);

// Job 3: Restart Emulator
export const restartEmulator = inngest.createFunction(
  { id: "restart-emulator", triggers: { event: "android/emulator.restart" } },
  async ({ event, step }) => {
    const { projectId, sessionId, emulatorType, androidVersion } = event.data as EmulatorEvent;
    const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";

    await step.run("trigger-runtime-reboot", async () => {
      try {
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "warning",
          tag: "system",
          message: "Initiating virtual device warm reboot cycle...",
        });

        // Stop first
        await ky.post("http://localhost:3001/emulator/stop", {
          json: { sessionId },
          timeout: 5000,
        }).catch(() => {});

        // Start again
        await ky.post("http://localhost:3001/emulator/start", {
          json: {
            projectId,
            sessionId,
            emulatorType,
            androidVersion,
          },
          timeout: 10000,
        });
      } catch (err: any) {
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "error",
          tag: "system",
          message: `Reboot failure: ${err.message}`,
        });
      }
    });

    return { success: true };
  }
);

// Job 4: Install APK
export const installApk = inngest.createFunction(
  { id: "install-apk-emulator", triggers: { event: "android/emulator.installApk" } },
  async ({ event, step }) => {
    const { projectId, sessionId, buildId } = event.data as EmulatorInstallEvent;
    const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";

    await step.run("trigger-runtime-install", async () => {
      try {
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "info",
          tag: "adb",
          message: "Transferring APK binary and executing adb pm install...",
        });

        const response = await ky.post("http://localhost:3001/emulator/install", {
          json: {
            projectId,
            sessionId,
            buildId,
          },
          timeout: 30000, // May take time
        }).json<{ success: boolean; message: string }>();

        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "info",
          tag: "adb",
          message: response.message || "App installed and intent launched successfully.",
        });
      } catch (err: any) {
        await convex.mutation(api.emulator.appendEmulatorLogs, {
          internalKey,
          projectId,
          sessionId,
          level: "error",
          tag: "adb",
          message: `Installation failed: ${err.message}`,
        });
      }
    });

    return { success: true };
  }
);

// Job 5: Cleanup Idle Sessions
export const cleanupIdleSessions = inngest.createFunction(
  { id: "cleanup-idle-sessions", triggers: { event: "android/emulator.cleanup" } },
  async ({ step }) => {
    return { success: true };
  }
);

