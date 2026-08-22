// src/inngest/functions.ts
import { firecrawl } from "@/lib/firecrawl";
import { inngest } from "./client";
import { getActiveAIModel } from "@/lib/ai-model";
import { generateText } from "ai";

const URL_REGEX = /https?:\/\/[^\s]+/g;
export const demoGenerate = inngest.createFunction(
  { id: "demo-generate", triggers: { event: "app/task.created" } },
  async ({ event, step }) => {
    const {prompt } = event.data as { prompt: string };
    const urls = await step.run("extract-urls", async () => {
      // Simulate URL extraction from the prompt
      return prompt.match(URL_REGEX) || [];
    }) as string[];

    const scrapedContent = await step.run("scrape-urls", async () => {
      // Simulate scraping content from the extracted URLs
      const results = await Promise.all(urls.map(async (url) => {
        // Simulate an API call to scrape content from each URL
       const result = await firecrawl.scrape(url
        , {formats:["markdown"]}
       );
        return result.markdown || "";
      }));
      return results.filter(Boolean).join("\n\n");
    });
    const finalPrompt = scrapedContent
    ? `Context:\n${scrapedContent}\n\nQuestions: ${prompt}`
    : prompt;
    await step.run("generate-text", async () => {
      return await generateText({
        model: getActiveAIModel(),
        prompt:finalPrompt,
        experimental_telemetry: {isEnabled:true, 
            recordInputs: true, // Record the inputs to the function
            recordOutputs: true, // Record the outputs from the function
           // customData: { demo: "blocking-api" }
        } 
      });
    });

    
  }
);

export const demoError = inngest.createFunction(
  { id: "demo-error", triggers: { event: "demo/error" } },
  async({step})=>{
    await step.run("fail", async()=>{
        throw new Error("This is a demo error from Inngest!");
    });
  }
);

