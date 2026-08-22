import { inngest } from "@/inngest/client";
import { convex } from "@/lib/convex-client";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { NonRetriableError } from "inngest";
import ky from "ky";

interface BuildRequestedEvent {
  buildId: Id<"androidBuilds">;
  projectId: Id<"projects">;
}

export const buildAndroid = inngest.createFunction(
  {
    id: "build-android",
    triggers: {
      event: "android/build.requested",
    },
  },
  async ({ event, step }) => {
    const { buildId, projectId } = event.data as BuildRequestedEvent;
    const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";

    // Step 1: Set Status to building and fetch details
    const build = await step.run("get-build-details", async () => {
      await convex.mutation(api.android.updateBuildStatus, {
        internalKey,
        buildId,
        status: "building",
      });

      return await convex.query(api.android.getBuildById, {
        buildId,
        internalKey,
      });
    });

    if (!build) {
      throw new NonRetriableError(`Build record not found for ID: ${buildId}`);
    }

    // Step 2: Trigger build in Android Runtime Service
    await step.run("trigger-runtime-compilation", async () => {
      try {
        const response = await ky.post("http://localhost:3001/build", {
          json: {
            projectId,
            buildId,
            buildType: build.buildType,
          },
          timeout: 10000, // Timeout trigger quickly
        }).json<{ success: boolean; message: string }>();

        if (!response.success) {
          throw new Error(response.message || "Failed to trigger build in runtime service.");
        }
      } catch (err: any) {
        // Fallback: update status to failed in Convex immediately if service is offline
        await convex.mutation(api.android.updateBuildStatus, {
          internalKey,
          buildId,
          status: "failed",
          error: `Runtime Service Offline: ${err.message}`,
        });
        throw err;
      }
    });

    return { success: true };
  }
);

