import { createAgent, gemini, createNetwork } from "@inngest/agent-kit";

import { inngest } from "@/inngest/client";
import { Id } from "../../../../convex/_generated/dataModel";
import { NonRetriableError } from "inngest";
import { convex } from "@/lib/convex-client";
import { api } from "../../../../convex/_generated/api";
import { 
  CODING_AGENT_SYSTEM_PROMPT, 
  TITLE_GENERATOR_SYSTEM_PROMPT
} from "./constants";
import { DEFAULT_CONVERSATION_TITLE } from "../constants";
import { createReadFilesTool } from './tools/read-files';
import { createListFilesTool } from './tools/list-files';
import { createUpdateFileTool } from './tools/update-file';
import { createCreateFilesTool } from './tools/create-files';
import { createCreateFolderTool } from './tools/create-folder';
import { createRenameFileTool } from './tools/rename-file';
import { createDeleteFilesTool } from './tools/delete-files';
import { createScrapeUrlsTool } from './tools/scrape-urls';
import { 
  createCreateActivityTool, 
  createCreateComposeScreenTool, 
  createCreateLayoutXMLTool, 
  createCreateViewModelTool, 
  createCreateRepositoryTool, 
  createUpdateManifestTool, 
  createGenerateAPKTool, 
  createGenerateAABTool, 
  createFixAndroidErrorsTool,
  createCreateRoomDatabaseTool,
  createCreateRetrofitClientTool,
  createGetEmulatorStatusTool,
  createGetEmulatorLogcatTool,
  createSendEmulatorCommandTool,
  createCaptureEmulatorScreenshotTool,
  createInstallApkToEmulatorTool
} from "./tools/android-tools";

interface MessageEvent {
  messageId: Id<"messages">;
  conversationId: Id<"conversations">;
  projectId: Id<"projects">;
  message: string;
}

export const processMessage = inngest.createFunction(
  {
    id: "process-message",
    triggers: {
      event: "message/sent",
    },
    cancelOn: [
      {
        event: "message/cancel",
        if: "event.data.messageId == async.data.messageId",
      },
    ],
    onFailure: async ({ event, step }) => {
      const { messageId } = event.data.event.data as MessageEvent;
      const internalKey = process.env.CONVEX_INTERNAL_KEY;

      // Update the message with error content
      if (internalKey) {
        await step.run("update-message-on-failure", async () => {
          await convex.mutation(api.system.updateMessageContent, {
            internalKey,
            messageId,
            content:
              "My apologies, I encountered an error while processing your request. Let me know if you need anything else!",
          });
        });
      }
    }
  },
  async ({ event, step }) => {
    const { 
      messageId, 
      conversationId,
      projectId,
      message
    } = event.data as MessageEvent;

    const internalKey = process.env.CONVEX_INTERNAL_KEY; 
    const geminiApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    if (!internalKey) {
      throw new NonRetriableError("CONVEX_INTERNAL_KEY is not configured");
    }

    if (!geminiApiKey) {
      throw new NonRetriableError("GOOGLE_GENERATIVE_AI_API_KEY is not configured");
    }

    // TODO: Check if this is needed
    await step.sleep("wait-for-db-sync", "1s");

    // Get project type telemetry
    const project = await step.run("get-project", async () => {
      return await convex.query(api.system.getProjectForSystem, {
        internalKey,
        projectId,
      });
    });

    const projectFiles = await step.run("get-project-files", async () => {
      return await convex.query(api.system.getProjectFiles, {
        internalKey,
        projectId,
      });
    });

    const hasAndroidFiles = projectFiles.some(f => 
      f.name === "AndroidManifest.xml" || 
      f.name === "build.gradle" || 
      f.name === "build.gradle.kts" || 
      f.name === "settings.gradle" || 
      f.name === "settings.gradle.kts"
    );

    const isAndroid = project?.projectType === "android" || hasAndroidFiles;

    // Get conversation for title generation check
    const conversation = await step.run("get-conversation", async () => {
      return await convex.query(api.system.getConversationById, {
        internalKey,
        conversationId,
      });
    });

    if (!conversation) {
      throw new NonRetriableError("Conversation not found");
    }

    // Fetch recent messages for conversation context
    const recentMessages = await step.run("get-recent-messages", async () => {
      return await convex.query(api.system.getRecentMessages, {
        internalKey,
        conversationId,
        limit: 10,
      });
    });

    // Build system prompt with conversation history (exclude the current processing message)
    let systemPrompt = CODING_AGENT_SYSTEM_PROMPT;

    if (isAndroid) {
      systemPrompt += `\n\n<android_context>
You are an expert Android Engineer specializing in Kotlin, AndroidX, Jetpack Compose, XML Layouts, MVVM Architecture, Hilt Dependency Injection, Room Database, Retrofit Networking, Material 3 Design System, Coroutines, Flow, WorkManager, Navigation Component, Firebase Services, Play Store Deployment, Android Security, and Performance Optimization.

Generate production-ready Android code only.
Prefer:
- Kotlin over Java
- Jetpack Compose when appropriate
- MVVM architecture
- Material 3 styling
- Clean Architecture principles
- Dependency Injection with Hilt

Avoid deprecated APIs. Always generate complete implementations.
When asked to compile or build packages, call generateAPK or generateAAB tools.

You also have access to Cloud Android Emulator tools:
- Use getEmulatorStatus to check the status of the Android Emulator.
- Use getEmulatorLogcat to read system logs, trace crashes, and debug application execution.
- Use sendEmulatorCommand to perform simulated touch screen actions (clicks, typed text, hardware key presses, launching apps).
- Use captureEmulatorScreenshot to view the rendered UI.
- Use installApkToEmulator to deploy the latest compiled debug APK on the emulator.

If the user reports app issues or you need to inspect runtime crashes/logs, check the emulator status first and query logcat.
</android_context>`;
    }

    // Filter out the current processing message and empty messages
    const contextMessages = recentMessages.filter(
      (msg) => msg._id !== messageId && msg.content.trim() !== ""
    );

    if (contextMessages.length > 0) {
      const historyText = contextMessages
        .map((msg) => `${msg.role.toUpperCase()}: ${msg.content}`)
        .join("\n\n");

      systemPrompt += `\n\n## Previous Conversation (for context only - do NOT repeat these responses):\n${historyText}\n\n## Current Request:\nRespond ONLY to the user's new message below. Do not repeat or reference your previous responses.`;
    }

    // Generate conversation title if it's still the default
    const shouldGenerateTitle =
      conversation.title === DEFAULT_CONVERSATION_TITLE;

    if (shouldGenerateTitle) {
       const titleAgent = createAgent({
        name: "title-generator",
        system: TITLE_GENERATOR_SYSTEM_PROMPT,
        model: gemini({
          model: "gemini-2.5-flash",
          apiKey: geminiApiKey,
          defaultParameters: {
            generationConfig: { temperature: 0, maxOutputTokens: 50 },
          },
        }),
       });

       const { output } = await titleAgent.run(message, { step });

       const textMessage = output.find(
        (m) => m.type === "text" && m.role === "assistant"
      );

      if (textMessage?.type === "text") {
         const title = 
          typeof textMessage.content === "string"
            ? textMessage.content.trim()
            : textMessage.content
              .map((c) => c.text)
              .join("")
              .trim();

        if (title) {
          await step.run("update-conversation-title", async () => {
            await convex.mutation(api.system.updateConversationTitle, {
              internalKey,
              conversationId,
              title,
            });
          });
        }
      }
    }

    // Define tools
    const tools: any[] = [
      createListFilesTool({ internalKey, projectId }),
      createReadFilesTool({ internalKey }),
      createUpdateFileTool({ internalKey }),
      createCreateFilesTool({ projectId, internalKey }),
      createCreateFolderTool({ projectId, internalKey }),
      createRenameFileTool({ internalKey }),
      createDeleteFilesTool({ internalKey }),
      createScrapeUrlsTool(),
    ];

    if (isAndroid) {
      tools.push(
        createCreateActivityTool({ projectId, internalKey }),
        createCreateComposeScreenTool({ projectId, internalKey }),
        createCreateLayoutXMLTool({ projectId, internalKey }),
        createCreateViewModelTool({ projectId, internalKey }),
        createCreateRepositoryTool({ projectId, internalKey }),
        createUpdateManifestTool({ projectId, internalKey }),
        createGenerateAPKTool({ projectId, internalKey }),
        createGenerateAABTool({ projectId, internalKey }),
        createFixAndroidErrorsTool(),
        createCreateRoomDatabaseTool({ projectId, internalKey }),
        createCreateRetrofitClientTool({ projectId, internalKey }),
        createGetEmulatorStatusTool({ projectId, internalKey }),
        createGetEmulatorLogcatTool({ projectId, internalKey }),
        createSendEmulatorCommandTool({ projectId, internalKey }),
        createCaptureEmulatorScreenshotTool({ projectId, internalKey }),
        createInstallApkToEmulatorTool({ projectId, internalKey })
      );
    }

    // Create the coding agent with file tools
    const codingAgent = createAgent({
      name: "minutes",
      description: "An expert AI coding assistant",
      system: systemPrompt,
       model: gemini({
        model: "gemini-2.5-flash",
        apiKey: geminiApiKey,
        defaultParameters: {
          generationConfig: { temperature: 0.3, maxOutputTokens: 16000 },
        },
       }),
       tools: tools as any,
    });

    // Create network with single agent
    const network = createNetwork({
      name: "minutes-network",
      agents: [codingAgent],
      maxIter: 20,
      router: ({ network }) => {
        const lastResult = network.state.results.at(-1);
        const hasTextResponse = lastResult?.output.some(
          (m) => m.type === "text" && m.role === "assistant"
        );
        const hasToolCalls = lastResult?.output.some(
          (m) => m.type === "tool_call"
        );

        // Anthropic outputs text AND tool calls together
        // Only stop if there's text WITHOUT tool calls (final response)
        if (hasTextResponse && !hasToolCalls) {
          return undefined;
        }
        return codingAgent;
      }
    });

    // Run the agent
    const result = await network.run(message);

    // Extract the assistant's text response from the last agent result
    const lastResult = result.state.results.at(-1);
    const textMessage = lastResult?.output.find(
      (m) => m.type === "text" && m.role === "assistant"
    );

    let assistantResponse =
      "I processed your request. Let me know if you need anything else!";

    if (textMessage?.type === "text") {
      assistantResponse =
        typeof textMessage.content === "string"
          ? textMessage.content
          : textMessage.content.map((c) => c.text).join("");
    }

    // Update the assistant message with the response (this also sets status to completed)
    await step.run("update-assistant-message", async () => {
      await convex.mutation(api.system.updateMessageContent, {
        internalKey,
        messageId,
        content: assistantResponse,
      })
    });

    return { success: true, messageId, conversationId };
  }
);
