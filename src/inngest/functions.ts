// src/inngest/functions.ts
import { inngest } from "./client";
import { google } from "@ai-sdk/google";
import { generateText } from "ai";

export const demoGenerate = inngest.createFunction(
  { id: "demo-generate", triggers: { event: "app/task.created" } },
  async ({  step }) => {
    await step.run("generate-text", async () => {
      return await generateText({
        model: google('gemini-2.5-flash'),
        prompt:"Write a haiku about the ocean",
      });
    });

    
  }
);