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
  console.log("[MESSAGES] START");
  let currentOperation = "START";

  try {
    // 1. Clerk Authentication
    currentOperation = "AUTH";
    const { userId } = await auth();

    if (!userId) {
      console.warn("[MESSAGES] FAILED AT: AUTH - No active session");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.log("[MESSAGES] AUTH OK");

    // 2. Validate CONVEX_INTERNAL_KEY
    currentOperation = "ENV_VALIDATION";
    const internalKey = process.env.CONVEX_INTERNAL_KEY;
    if (!internalKey) {
      console.error("[MESSAGES] FAILED AT: ENV_VALIDATION - CONVEX_INTERNAL_KEY is not configured");
      return NextResponse.json(
        { error: "Internal server configuration error" },
        { status: 500 }
      );
    }

    // 3. Parse & Validate Request Body
    currentOperation = "BODY_PARSING";
    let body: unknown;
    try {
      body = await request.json();
    } catch (parseError) {
      console.warn("[MESSAGES] FAILED AT: BODY_PARSING", parseError instanceof Error ? parseError.message : String(parseError));
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }

    currentOperation = "REQUEST_VALIDATION";
    const validationResult = requestSchema.safeParse(body);
    if (!validationResult.success) {
      console.warn("[MESSAGES] FAILED AT: REQUEST_VALIDATION", {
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
    console.log("[MESSAGES] VALIDATION OK");

    const { conversationId, message } = validationResult.data;

    // 4. Fetch Conversation from Convex
    currentOperation = "CONVERSATION_LOOKUP";
    console.log("[MESSAGES] CONVERSATION LOOKUP START");
    const conversation = await convex.query(api.system.getConversationById, {
      internalKey,
      conversationId: conversationId as Id<"conversations">,
    });

    if (!conversation) {
      console.warn("[MESSAGES] FAILED AT: CONVERSATION_LOOKUP - Conversation not found");
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }
    console.log("[MESSAGES] CONVERSATION LOOKUP OK");

    const projectId = conversation.projectId;

    // 5. Look up existing processing messages
    currentOperation = "PROCESSING_MESSAGES_LOOKUP";
    const processingMessages = await convex.query(
      api.system.getProcessingMessages,
      {
        internalKey,
        projectId,
      }
    );
    console.log("[MESSAGES] PROCESSING MESSAGES LOOKUP OK");

    // 6. Cancel existing processing messages if any
    currentOperation = "CANCELLATION";
    if (processingMessages.length > 0) {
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
    }
    console.log("[MESSAGES] CANCELLATION OK");

    // 7. Create user message in Convex
    currentOperation = "USER_MESSAGE_CREATION";
    await convex.mutation(api.system.createMessage, {
      internalKey,
      conversationId: conversationId as Id<"conversations">,
      projectId,
      role: "user",
      content: message,
    });
    console.log("[MESSAGES] USER MESSAGE CREATED");

    // 8. Create assistant placeholder message with processing status
    currentOperation = "ASSISTANT_MESSAGE_CREATION";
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
    console.log("[MESSAGES] ASSISTANT MESSAGE CREATED");

    // 9. Send message/sent event to Inngest
    currentOperation = "INNGEST_SEND";
    console.log("[MESSAGES] INNGEST SEND START");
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
    console.log("[MESSAGES] INNGEST SEND OK");

    console.log("[MESSAGES] COMPLETE");
    return NextResponse.json({
      success: true,
      eventId,
      messageId: assistantMessageId,
    });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    console.error(`[MESSAGES] FAILED AT: ${currentOperation}`);
    console.error("[MESSAGES] Error details:", {
      name: errorName,
      message: errorMessage,
      operation: currentOperation,
      stack: errorStack,
    });

    return NextResponse.json(
      {
        error: "Internal Server Error",
        operation: currentOperation,
        message: errorMessage,
      },
      { status: 500 }
    );
  }
}