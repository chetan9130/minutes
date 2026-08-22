import { createOpenAI } from "@ai-sdk/openai";
import { google } from "@ai-sdk/google";
import { openai as inngestOpenAI, gemini as inngestGemini } from "@inngest/agent-kit";
import OpenAI from "openai";

export const NVIDIA_MODEL_NAME = "nvidia/nemotron-3-ultra-550b-a55b";
export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";

/**
 * Returns true if a valid non-placeholder NVIDIA_API_KEY is configured.
 */
export function hasValidNvidiaKey(): boolean {
  const key = process.env.NVIDIA_API_KEY;
  return Boolean(key && key.trim() !== "" && !key.includes("your-key"));
}

export function getNvidiaApiKey(): string {
  if (hasValidNvidiaKey()) {
    return process.env.NVIDIA_API_KEY!;
  }
  return "";
}

/**
 * Direct OpenAI SDK client instance configured for NVIDIA Nemotron API.
 */
export function createNvidiaOpenAIClient(apiKey?: string): OpenAI {
  return new OpenAI({
    apiKey: apiKey || getNvidiaApiKey(),
    baseURL: NVIDIA_BASE_URL,
  });
}

/**
 * Vercel AI SDK provider instance configured for NVIDIA Nemotron API.
 */
export const nvidiaSdk = createOpenAI({
  baseURL: NVIDIA_BASE_URL,
  apiKey: getNvidiaApiKey(),
});

/**
 * Vercel AI SDK model for NVIDIA Nemotron.
 */
export const nvidiaNemotronModel = nvidiaSdk(NVIDIA_MODEL_NAME);

/**
 * Returns the active Vercel AI SDK model.
 * Uses NVIDIA Nemotron if a valid NVIDIA_API_KEY is configured; falls back to Gemini 2.5 Flash otherwise.
 */
export function getActiveAIModel(): any {
  if (hasValidNvidiaKey()) {
    return nvidiaNemotronModel as any;
  }
  return google("gemini-2.5-flash") as any;
}

/**
 * Helper to create an Inngest agent-kit model instance.
 * Uses NVIDIA Nemotron if a valid NVIDIA_API_KEY is configured; falls back to Gemini 2.5 Flash.
 */
export function getActiveInngestModel(options?: {
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
}) {
  if (hasValidNvidiaKey() || (options?.apiKey && !options.apiKey.includes("your-key"))) {
    const apiKey = options?.apiKey || getNvidiaApiKey();
    return inngestOpenAI({
      model: NVIDIA_MODEL_NAME,
      apiKey,
      baseUrl: NVIDIA_BASE_URL,
      defaultParameters: {
        temperature: options?.temperature ?? 0.3,
        max_completion_tokens: options?.maxTokens ?? 16000,
      },
    });
  }

  const geminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  return inngestGemini({
    model: "gemini-2.5-flash",
    apiKey: geminiKey,
    defaultParameters: {
      generationConfig: {
        temperature: options?.temperature ?? 0.3,
        maxOutputTokens: options?.maxTokens ?? 16000,
      },
    },
  });
}
