import {
  DEFAULT_SAMPLERS,
  estimateTokens,
  getProviderRoutingForModel,
  WRITING_STYLE_PROMPTS,
} from "../llm/config";
import type {
  OpenAIChatMessage,
  OpenRouterProviderRouting,
  SamplerSettings,
} from "../llm/config";
import { TIER_POLICIES } from "./config";
import type { SubscriptionTier, TierReasoningConfig } from "./config";

export interface EnforcedChatRequest {
  model: string;
  provider: OpenRouterProviderRouting;
  reasoning: TierReasoningConfig;
  samplers: SamplerSettings;
  messages: OpenAIChatMessage[];
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function isBuiltInStylePrompt(section: string): boolean {
  const trimmed = section.trimStart();
  return (
    trimmed.startsWith("You are writing an uncensored, character-driven interactive story.") ||
    trimmed.startsWith("You are writing an uncensored, atmospheric, deeply character-driven interactive story.") ||
    trimmed.startsWith("Write casual, grounded modern English roleplay") ||
    trimmed.startsWith("Write a lush, evocative, deeply atmospheric roleplay")
  );
}

const SHORT_LENGTH_LINE =
  "Write a tight, grounded beat: 1-3 sentences total. Stay in the moment and match the scene's tone directly.";
const MEDIUM_LENGTH_LINE =
  "Write a sharp, natural reply: 2-4 sentences total. Keep it brief on short turns instead of padding into a monologue.";
const FULL_LENGTH_LINE =
  "Write an immersive, vivid reply: 5-8 sentences total. Let the moment breathe with concrete detail and honest emotional weight, staying right in the scene or progressing only when it fits.";

const GROUP_SHORT_LENGTH_LINE =
  "Write at most 2-3 short lines total (1 sentence each, ~35 words max total). No extra narration.";
const GROUP_MEDIUM_LENGTH_LINE =
  "Write at most 3-4 short lines total (1 sentence per line, ~55 words max total). Keep each line punchy; no extra filler beats.";
const GROUP_FULL_LENGTH_LINE =
  "Write 4-6 short lines total (1-2 sentences per line, ~95 words max total), letting contrasting characters react naturally.";

function enforceReplyLengthInstruction(
  systemContent: string,
  tier: SubscriptionTier
): string {
  if (tier === "free") {
    return systemContent
      .replace(MEDIUM_LENGTH_LINE, SHORT_LENGTH_LINE)
      .replace(FULL_LENGTH_LINE, SHORT_LENGTH_LINE)
      .replace(GROUP_MEDIUM_LENGTH_LINE, GROUP_SHORT_LENGTH_LINE)
      .replace(GROUP_FULL_LENGTH_LINE, GROUP_SHORT_LENGTH_LINE);
  }
  if (tier === "kohai") {
    return systemContent
      .replace(SHORT_LENGTH_LINE, MEDIUM_LENGTH_LINE)
      .replace(FULL_LENGTH_LINE, MEDIUM_LENGTH_LINE)
      .replace(GROUP_SHORT_LENGTH_LINE, GROUP_MEDIUM_LENGTH_LINE)
      .replace(GROUP_FULL_LENGTH_LINE, GROUP_MEDIUM_LENGTH_LINE);
  }
  return systemContent;
}

function stripFreeMemoryBlocksFromSystem(systemContent: string): string {
  let out = systemContent;
  // Remove Long-Term Memory Summary section (between separator and next section/end)
  out = out.replace(
    /\n\n---\n\n### Long-Term Memory Summary[\s\S]*?(?=\n\n---\n\n### Current Turn|$)/g,
    ""
  );
  // Remove any standalone Pinned Memories block if present
  out = out.replace(
    /\n\n---\n\n### Pinned Memories[\s\S]*?(?=\n\n---\n\n|$)/g,
    ""
  );
  out = out.replace(/^### Pinned Memories[\s\S]*?(?=\n\n---\n\n|$)/g, "");
  // Remove Unknown to ... block if somehow injected into system
  out = out.replace(
    /\n\n---\n\n### Unknown to [^\n]*[\s\S]*?(?=\n\n---\n\n|$)/g,
    ""
  );
  // Remove Author's Note block if somehow injected into system
  out = out.replace(
    /\n\n---\n\n### Author's Note[\s\S]*?(?=\n\n---\n\n|$)/g,
    ""
  );
  return out;
}

function stripContextNoteFromUser(content: string): string {
  return content
    .replace(/\n\n<context_note>[\s\S]*?<\/context_note>\s*$/gi, "")
    .replace(/<context_note>[\s\S]*?<\/context_note>/gi, "")
    .trimEnd();
}

export function enforceChatRequestForTier(
  tier: SubscriptionTier,
  rawMessages: OpenAIChatMessage[],
  rawSamplers?: Partial<SamplerSettings>
): EnforcedChatRequest {
  const policy = TIER_POLICIES[tier];

  // 1. Samplers
  const enforcedSamplers: SamplerSettings = policy.allowAdvancedSamplers
    ? {
        temperature: clamp(
          rawSamplers?.temperature ?? DEFAULT_SAMPLERS.temperature,
          0,
          2
        ),
        minP: clamp(rawSamplers?.minP ?? DEFAULT_SAMPLERS.minP, 0, 0.5),
        topP: clamp(rawSamplers?.topP ?? DEFAULT_SAMPLERS.topP, 0.1, 1),
        repetitionPenalty: clamp(
          rawSamplers?.repetitionPenalty ?? DEFAULT_SAMPLERS.repetitionPenalty,
          0.9,
          1.5
        ),
        maxTokens: Math.round(
          clamp(rawSamplers?.maxTokens ?? DEFAULT_SAMPLERS.maxTokens, 64, 4096)
        ),
        contextLimit: Math.round(
          clamp(
            rawSamplers?.contextLimit ?? policy.contextLimit,
            2048,
            policy.contextLimit
          )
        ),
      }
    : {
        temperature: DEFAULT_SAMPLERS.temperature,
        minP: DEFAULT_SAMPLERS.minP,
        topP: DEFAULT_SAMPLERS.topP,
        repetitionPenalty: DEFAULT_SAMPLERS.repetitionPenalty,
        maxTokens: Math.round(
          clamp(
            rawSamplers?.maxTokens ?? DEFAULT_SAMPLERS.maxTokens,
            128,
            policy.maxReplyTokens
          )
        ),
        contextLimit: policy.contextLimit,
      };

  // 2. Single-system & prompt sanitization (preserve byte-identical strings when valid!)
  let systemMsg: OpenAIChatMessage | null = null;
  const nonSystemMsgs: OpenAIChatMessage[] = [];

  for (let i = 0; i < rawMessages.length; i += 1) {
    const msg = rawMessages[i];
    if (!msg || typeof msg.content !== "string") continue;
    if (msg.role === "system") {
      if (!systemMsg) {
        systemMsg = { role: "system", content: msg.content };
      }
      // Drop any extra system messages beyond the first
      continue;
    }
    if (msg.role === "user" || msg.role === "assistant") {
      nonSystemMsgs.push({ role: msg.role, content: msg.content });
    }
  }

  if (systemMsg) {
    let sysContent = systemMsg.content;

    if (!policy.allowCustomSystemPrompt) {
      const sep = "\n\n---\n\n";
      const sepIdx = sysContent.indexOf(sep);
      const firstSection = sepIdx === -1 ? sysContent : sysContent.slice(0, sepIdx);
      if (!isBuiltInStylePrompt(firstSection)) {
        const rest = sepIdx === -1 ? "" : sysContent.slice(sepIdx);
        sysContent = `${WRITING_STYLE_PROMPTS.GROUNDED_MODERN}${rest}`;
      }
    }

    if (!policy.allowMemory) {
      sysContent = stripFreeMemoryBlocksFromSystem(sysContent);
    }

    sysContent = enforceReplyLengthInstruction(sysContent, tier);

    if (sysContent !== systemMsg.content) {
      systemMsg = { role: "system", content: sysContent };
    }
  }

  if (!policy.allowMemory && nonSystemMsgs.length > 0) {
    for (let i = nonSystemMsgs.length - 1; i >= 0; i -= 1) {
      if (nonSystemMsgs[i].role === "user") {
        const cleaned = stripContextNoteFromUser(nonSystemMsgs[i].content);
        if (cleaned !== nonSystemMsgs[i].content) {
          nonSystemMsgs[i] = { role: "user", content: cleaned };
        }
        break;
      }
    }
  }

  const sanitizedMessages: OpenAIChatMessage[] = systemMsg
    ? [systemMsg, ...nonSystemMsgs]
    : nonSystemMsgs;

  // 3. Context limit enforcement (fast path preserves exact message array)
  const reserveTokens = Math.max(256, enforcedSamplers.maxTokens + 256);
  let totalTokens = 0;
  for (let i = 0; i < sanitizedMessages.length; i += 1) {
    totalTokens += estimateTokens(sanitizedMessages[i].content);
  }

  let enforcedMessages: OpenAIChatMessage[];
  if (totalTokens + reserveTokens <= enforcedSamplers.contextLimit) {
    enforcedMessages = sanitizedMessages;
  } else {
    const systemTokens = systemMsg ? estimateTokens(systemMsg.content) : 0;
    const budget = Math.max(
      512,
      enforcedSamplers.contextLimit - reserveTokens - systemTokens
    );
    const keptRev: OpenAIChatMessage[] = [];
    let used = 0;
    for (let i = nonSystemMsgs.length - 1; i >= 0; i -= 1) {
      const m = nonSystemMsgs[i];
      const t = estimateTokens(m.content);
      if (keptRev.length > 0 && used + t > budget) {
        break;
      }
      keptRev.push(m);
      used += t;
    }
    const kept = keptRev.reverse();
    enforcedMessages = systemMsg ? [systemMsg, ...kept] : kept;
  }

  return {
    model: policy.modelId,
    provider: getProviderRoutingForModel(policy.modelId),
    reasoning:
      policy.reasoning.enabled
        ? {
            enabled: true,
            effort: policy.reasoning.effort,
            exclude: policy.reasoning.exclude,
          }
        : {
            enabled: false,
          },
    samplers: enforcedSamplers,
    messages: enforcedMessages,
  };
}
