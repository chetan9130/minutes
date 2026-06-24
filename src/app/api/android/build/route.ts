import { NextResponse } from "next/server";
import { inngest } from "@/inngest/client";

export async function POST(request: Request) {
  try {
    const { buildId, projectId } = await request.json();
    if (!buildId || !projectId) {
      return NextResponse.json({ error: "Missing buildId or projectId" }, { status: 400 });
    }

    const event = await inngest.send({
      name: "android/build.requested",
      data: { buildId, projectId },
    });

    return NextResponse.json({ success: true, eventId: event.ids[0] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
