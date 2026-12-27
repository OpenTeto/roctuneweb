import "server-only";
import { getProviderRoutingForModel, LLM_CONFIG } from "@/lib/llm/config";
import { getLlmHeaders, getOpenRouterApiKey } from "@/lib/llm/server-config";

export const UTILITY_LLM_MODEL_ID = "deepseek/deepseek-v4.1-flash-1214:floor";

export interface CallUtilityLLMOptions {
  systemPrompt: string;
  userPrompt: string;
  signal: AbortSignal;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  validate?: (content: string) => boolean;
}

/**
 * Calls the dedicated utility model (deepseek/deepseek-v4.1-flash-1214:floor)
 * directly on OpenRouter with reasoning disabled and no fallback to the main chat model.
 */
export async function callUtilityLLM(
  opts: CallUtilityLLMOptions
): Promise<string | null> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey || opts.signal.aborted) return null;

  const temperature = opts.temperature ?? 0.15;
  const maxTokens = opts.maxTokens ?? 800;
  const timeoutMs = Math.max(opts.timeoutMs ?? 25000, 20000);

  try {
    const body: Record<string, unknown> = {
      model: UTILITY_LLM_MODEL_ID,
      provider: getProviderRoutingForModel(UTILITY_LLM_MODEL_ID),
      reasoning: {
        enabled: false,
      },
      messages: [
        { role: "system", content: opts.systemPrompt },
        { role: "user", content: opts.userPrompt },
      ],
      stream: false,
      temperature,
      max_tokens: maxTokens,
    };

    if (opts.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const res = await fetch(`${LLM_CONFIG.baseUrl}/chat/completions`, {
      method: "POST",
      headers: getLlmHeaders(apiKey),
      body: JSON.stringify(body),
      signal: AbortSignal.any([opts.signal, AbortSignal.timeout(timeoutMs)]),
    });

    if (!res.ok) return null;

    const data = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
    } | null;

    const content = data?.choices?.[0]?.message?.content ?? "";
    if (!content.trim()) return null;
    if (opts.validate && !opts.validate(content)) return null;

    return content;
  } catch {
    return null;
  }
}
