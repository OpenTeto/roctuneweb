import {
  getProviderRoutingForModel,
  LLM_CONFIG,
} from "@/lib/llm/config";

export function getOpenRouterApiKey(): string {
  return (process.env.OPENROUTER_API_KEY || "").trim();
}

export function getLlmHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    "HTTP-Referer": "https://norys.lol",
    "X-Title": "Norys",
  };
}

export const OPENROUTER_PROVIDER_CONFIG = getProviderRoutingForModel(
  LLM_CONFIG.modelId
);

export const OPENROUTER_REASONING_CONFIG = LLM_CONFIG.reasoning.enabled
  ? {
      enabled: true,
      effort: LLM_CONFIG.reasoning.effort,
      exclude: LLM_CONFIG.reasoning.exclude,
    }
  : {
      enabled: false,
    };
