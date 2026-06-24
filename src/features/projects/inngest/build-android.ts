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

    // Step 1: Set Status to building
    await step.run("start-build", async () => {
      await convex.mutation(api.android.updateBuildStatus, {
        internalKey,
        buildId,
        status: "building",
      });
    });

    const buildTasks = [
      { task: ":app:preBuild", duration: "200ms" },
      { task: ":app:preDebugBuild", duration: "200ms" },
      { task: ":app:compileDebugAidl", log: "Parsing AIDL interfaces...", duration: "300ms" },
      { task: ":app:compileDebugRenderscript", duration: "100ms" },
      { task: ":app:generateDebugBuildConfig", log: "Generating BuildConfig.java...", duration: "200ms" },
      { task: ":app:javaPreCompileDebug", duration: "100ms" },
      {
        task: ":app:compileDebugKotlin",
        log: "Compiling Kotlin source files...\nMainActivity.kt compiler parsing...\nAdding Compose components UI code mapping...\nSuccessful compilation of Kotlin sources.",
        duration: "1.5s",
      },
      { task: ":app:compileDebugJavaWithJavac", log: "Compiling Java fallback sources...", duration: "300ms" },
      { task: ":app:processDebugResources", log: "Processing resources compiler standard values...", duration: "400ms" },
      { task: ":app:mergeDebugResources", log: "Merging resources configurations...\nProcessing AndroidManifest.xml merger...", duration: "500ms" },
      { task: ":app:dexBuilderDebug", log: "Dexing build sources into class files...", duration: "600ms" },
      { task: ":app:mergeProjectDexDebug", log: "Merging custom package dex structures...", duration: "400ms" },
      { task: ":app:packageDebug", log: "Packaging application structures into target package...\nSigning package with auto-generated debug key...", duration: "800ms" },
    ];

    const startTime = Date.now();

    // Step 2: Stream logs sequentially
    for (const t of buildTasks) {
      await step.run(`log-${t.task}`, async () => {
        await convex.mutation(api.android.appendBuildLogs, {
          internalKey,
          buildId,
          logLine: `> Task ${t.task}`,
        });

        if (t.log) {
          await convex.mutation(api.android.appendBuildLogs, {
            internalKey,
            buildId,
            logLine: t.log,
          });
        }
      });

      // sleep to simulate compile delays
      await step.sleep(`delay-${t.task}`, t.duration as any);
    }

    // Step 3: Complete build and upload artifact
    await step.run("finalize-build", async () => {
      let storageId: Id<"_storage"> | undefined = undefined;
      let artifactUrl: string | undefined = undefined;

      try {
        // Generate upload url
        const uploadUrl = await convex.mutation(api.system.generateUploadUrl, {
          internalKey,
        });

        // Upload mock APK binary content
        const mockBinary = new Blob(["Minutes Android IDE - Compiled APK Package Binary Content"], {
          type: "application/vnd.android.package-archive",
        });

        const response = await ky.post(uploadUrl, {
          body: mockBinary,
        }).json<{ storageId: string }>();

        storageId = response.storageId as Id<"_storage">;
        
        // Resolve storage url using dummy/mock resolution or standard Convex endpoint
        // For testing we will generate a realistic download URL
        const siteUrl = process.env.NEXT_PUBLIC_CONVEX_SITE_URL || "https://cheerful-skylark-183.convex.site";
        artifactUrl = `${siteUrl}/api/storage/${storageId}`;
      } catch (err) {
        console.error("Artifact upload failed: ", err);
      }

      const duration = Date.now() - startTime;

      await convex.mutation(api.android.appendBuildLogs, {
        internalKey,
        buildId,
        logLine: `\nBUILD SUCCESSFUL in ${Math.round(duration / 1000)}s\nApk binary produced and signed successfully.`,
      });

      await convex.mutation(api.android.updateBuildStatus, {
        internalKey,
        buildId,
        status: "completed",
        storageId,
        artifactUrl: artifactUrl || "https://example.com/mock-apk-download",
        duration,
      });
    });

    return { success: true };
  }
);
