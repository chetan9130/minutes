import { NextResponse } from "next/server";
import { inngest } from "@/inngest/client";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, projectId, sessionId } = body;

    if (!action || !projectId || !sessionId) {
      return NextResponse.json({ error: "Missing action, projectId, or sessionId" }, { status: 400 });
    }

    let eventName = "";
    let eventData: any = { projectId, sessionId };

    if (action === "start") {
      eventName = "android/emulator.start";
      eventData.emulatorType = body.emulatorType || "Pixel 8 Pro";
      eventData.androidVersion = body.androidVersion || "Android 14";
    } else if (action === "stop") {
      eventName = "android/emulator.stop";
    } else if (action === "restart") {
      eventName = "android/emulator.restart";
      eventData.emulatorType = body.emulatorType || "Pixel 8 Pro";
      eventData.androidVersion = body.androidVersion || "Android 14";
    } else if (action === "installApk") {
      eventName = "android/emulator.installApk";
      eventData.buildId = body.buildId;
      if (!body.buildId) {
        return NextResponse.json({ error: "Missing buildId for installation" }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: `Invalid action: ${action}` }, { status: 400 });
    }

    const event = await inngest.send({
      name: eventName,
      data: eventData,
    });

    return NextResponse.json({ success: true, eventId: event.ids[0] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
