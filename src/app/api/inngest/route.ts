import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { processMessage } from "@/features/conversations/inngest/process-message";
import { exportToGithub } from "@/features/projects/inngest/export-to-github";
import { importGithubRepo } from "@/features/projects/inngest/import-github-repo";
import { buildAndroid } from "@/features/projects/inngest/build-android";
import { 
  startEmulator, 
  stopEmulator, 
  restartEmulator, 
  installApk, 
  cleanupIdleSessions 
} from "@/features/projects/inngest/emulator-jobs";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    processMessage, 
    exportToGithub, 
    importGithubRepo, 
    buildAndroid,
    startEmulator,
    stopEmulator,
    restartEmulator,
    installApk,
    cleanupIdleSessions
  ],
});
