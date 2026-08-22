import { NextResponse } from "next/server";
import { inngest } from "@/inngest/client";
import { convex } from "@/lib/convex-client";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";

type AndroidBuildType = "debug_apk" | "release_apk" | "aab";

export async function POST(request: Request) {
  try {
    const { buildId: requestedBuildId, projectId, buildType } = await request.json();
    if (!projectId) {
      return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
    }

    let buildId = requestedBuildId as Id<"androidBuilds"> | undefined;

    if (buildId) {
      const internalKey = process.env.CONVEX_INTERNAL_KEY || "minutes-internal-secure-key";
      const build = await convex.query(api.android.getBuildById, {
        internalKey,
        buildId,
      });
      buildId = build._id;
    } else {
      if (!buildType) {
        return NextResponse.json({ error: "Missing buildType when buildId is not provided" }, { status: 400 });
      }

      buildId = await convex.mutation(api.android.requestBuild, {
        projectId: projectId as Id<"projects">,
        buildType: buildType as AndroidBuildType,
      });
    }

    const event = await inngest.send({
      name: "android/build.requested",
      data: { buildId, projectId },
    });

    return NextResponse.json({ success: true, buildId, eventId: event.ids[0] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
