import { z } from "zod";
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";

import { inngest } from "@/inngest/client";
import { convex } from "@/lib/convex-client";

import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";

const requestSchema = z.object({
  conversationId: z.string().min(1, "conversationId is required"),
  message: z.string().min(1, "message cannot be empty"),
});

export async function POST(request: Request) {
  console.log("[API /api/messages] Request received");

  try {
    // 1. Clerk Authentication
    console.log("[API /api/messages] Authenticating user with Clerk...");
    const { userId } = await auth();

    if (!userId) {
      console.warn("[API /api/messages] Unauthorized: No active Clerk session");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.log("[API /api/messages] User authenticated successfully:", { userId });

    // 2. Validate CONVEX_INTERNAL_KEY
    const internalKey = process.env.CONVEX_INTERNAL_KEY;
    if (!internalKey) {
      console.error(
        "[API /api/messages] Configuration error: CONVEX_INTERNAL_KEY is not configured in environment"
      );
      return NextResponse.json(
        { error: "Internal server configuration error" },
        { status: 500 }
      );
    }

    // 3. Parse & Validate Request Body
    console.log("[API /api/messages] Parsing and validating request body...");
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      console.warn("[API /api/messages] Failed to parse request JSON body");
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }

    const validationResult = requestSchema.safeParse(body);
    if (!validationResult.success) {
      console.warn("[API /api/messages] Request validation failed:", {
        issues: validationResult.error.flatten().fieldErrors,
      });
      return NextResponse.json(
        {
          error: "Invalid request payload",
          details: validationResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { conversationId, message } = validationResult.data;
    console.log("[API /api/messages] Request validated successfully:", {
      conversationId,
      messageLength: message.length,
    });

    // 4. Fetch Conversation from Convex
    console.log("[API /api/messages] Looking up conversation in Convex:", {
      conversationId,
    });
    const conversation = await convex.query(api.system.getConversationById, {
      internalKey,
      conversationId: conversationId as Id<"conversations">,
    });

    if (!conversation) {
      console.warn("[API /api/messages] Conversation not found:", {
        conversationId,
      });
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    const projectId = conversation.projectId;
    console.log("[API /api/messages] Conversation retrieved:", {
      conversationId,
      projectId,
    });

    // 5. Look up existing processing messages
    console.log(
      "[API /api/messages] Checking for active processing messages in project:",
      { projectId }
    );
    const processingMessages = await convex.query(
      api.system.getProcessingMessages,
      {
        internalKey,
        projectId,
      }
    );

    // 6. Cancel existing processing messages if any
    if (processingMessages.length > 0) {
      console.log(
        "[API /api/messages] Cancelling active processing messages:",
        {
          count: processingMessages.length,
          messageIds: processingMessages.map((msg) => msg._id),
        }
      );

      await Promise.all(
        processingMessages.map(async (msg) => {
          await inngest.send({
            name: "message/cancel",
            data: {
              messageId: msg._id,
            },
          });

          await convex.mutation(api.system.updateMessageStatus, {
            internalKey,
            messageId: msg._id,
            status: "cancelled",
          });
        })
      );

      console.log(
        "[API /api/messages] Successfully cancelled existing processing messages"
      );
    } else {
      console.log("[API /api/messages] No active processing messages found");
    }

    // 7. Create user message in Convex
    console.log("[API /api/messages] Creating user message in Convex...", {
      conversationId,
      projectId,
    });
    await convex.mutation(api.system.createMessage, {
      internalKey,
      conversationId: conversationId as Id<"conversations">,
      projectId,
      role: "user",
      content: message,
    });
    console.log("[API /api/messages] User message created successfully");

    // 8. Create assistant placeholder message with processing status
    console.log(
      "[API /api/messages] Creating assistant placeholder message in Convex...",
      { conversationId, projectId }
    );
    const assistantMessageId = await convex.mutation(
      api.system.createMessage,
      {
        internalKey,
        conversationId: conversationId as Id<"conversations">,
        projectId,
        role: "assistant",
        content: "",
        status: "processing",
      }
    );
    console.log(
      "[API /api/messages] Assistant message created successfully:",
      { assistantMessageId }
    );

    // 9. Send message/sent event to Inngest
    console.log("[API /api/messages] Sending message/sent event to Inngest...", {
      messageId: assistantMessageId,
      conversationId,
      projectId,
      messageLength: message.length,
    });
    const event = await inngest.send({
      name: "message/sent",
      data: {
        messageId: assistantMessageId,
        conversationId: conversationId as Id<"conversations">,
        projectId,
        message,
      },
    });

    const eventId = event?.ids?.[0] ?? null;
    console.log("[API /api/messages] Inngest event dispatched successfully:", {
      eventId,
      messageId: assistantMessageId,
    });

    return NextResponse.json({
      success: true,
      eventId,
      messageId: assistantMessageId,
    });
  } catch (error) {
    console.error(
      "[API /api/messages] Unhandled error processing request:",
      error instanceof Error ? error.message : String(error)
    );

    return NextResponse.json(
      {
        error: "Internal Server Error",
        message:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while processing the message",
      },
      { status: 500 }
    );
  }
}