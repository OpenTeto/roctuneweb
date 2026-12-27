export type SubscriptionTier = "free" | "kohai" | "shinobi";
export type TierReplyLength = "short" | "medium" | "full";

export type TierReasoningConfig =
  | { enabled: false }
  | { enabled: true; effort: "low"; exclude: true };

export interface TierPolicy {
  id: SubscriptionTier;
  label: string;
  modelId: string;
  modelShortLabel: string;
  reasoning: TierReasoningConfig;
  contextLimit: number;
  /** Backend daily cap (for shinobi, silent fair-use limit never sent to client). */
  dailyMessageLimit: number;
  showUnlimited: boolean;
  rateLimitPerMinute: number | null;
  allowInspector: boolean;
  allowMemory: boolean;
  maxPinnedMemories: number | null;
  allowCustomSystemPrompt: boolean;
  allowAdvancedSamplers: boolean;
  allowedReplyLengths: readonly TierReplyLength[];
  defaultReplyLength: TierReplyLength;
  maxReplyTokens: number;
  introPriceUsd: number;
  regularPriceUsd: number;
  pricePeriodLabel: string;
}

export const TIER_POLICIES: Record<SubscriptionTier, TierPolicy> = {
  free: {
    id: "free",
    label: "Free",
    modelId: "deepseek/deepseek-v4.1-flash-1214:floor",
    modelShortLabel: "Standard model",
    reasoning: { enabled: false },
    contextLimit: 4096,
    dailyMessageLimit: 35,
    showUnlimited: false,
    rateLimitPerMinute: null,
    allowInspector: false,
    allowMemory: false,
    maxPinnedMemories: 0,
    allowCustomSystemPrompt: false,
    allowAdvancedSamplers: false,
    allowedReplyLengths: ["short"],
    defaultReplyLength: "short",
    maxReplyTokens: 280,
    introPriceUsd: 0,
    regularPriceUsd: 0,
    pricePeriodLabel: "Free forever",
  },
  kohai: {
    id: "kohai",
    label: "Kohai",
    modelId: "deepseek/deepseek-v4.1-flash-1214:floor",
    modelShortLabel: "Standard model",
    reasoning: { enabled: false },
    contextLimit: 12288,
    dailyMessageLimit: 100,
    showUnlimited: false,
    rateLimitPerMinute: null,
    allowInspector: true,
    allowMemory: true,
    maxPinnedMemories: 20,
    allowCustomSystemPrompt: false,
    allowAdvancedSamplers: false,
    allowedReplyLengths: ["medium"],
    defaultReplyLength: "medium",
    maxReplyTokens: 520,
    introPriceUsd: 3.99,
    regularPriceUsd: 4.99,
    pricePeriodLabel: "Launch month",
  },
  shinobi: {
    id: "shinobi",
    label: "Shinobi",
    modelId: "z-ai/glm-5.3-flash:floor",
    modelShortLabel: "Our best model",
    reasoning: { enabled: true, effort: "low", exclude: true },
    contextLimit: 32768,
    dailyMessageLimit: 256,
    showUnlimited: true,
    rateLimitPerMinute: 12,
    allowInspector: true,
    allowMemory: true,
    maxPinnedMemories: null,
    allowCustomSystemPrompt: true,
    allowAdvancedSamplers: true,
    allowedReplyLengths: ["short", "medium", "full"],
    defaultReplyLength: "medium",
    maxReplyTokens: 4096,
    introPriceUsd: 12.99,
    regularPriceUsd: 14.99,
    pricePeriodLabel: "Launch month",
  },
};

export interface TierLimitsSnapshot {
  contextLimit: number;
  maxPinnedMemories: number | null;
  allowInspector: boolean;
  allowMemory: boolean;
  allowCustomSystemPrompt: boolean;
  allowAdvancedSamplers: boolean;
  allowedReplyLengths: readonly TierReplyLength[];
  defaultReplyLength: TierReplyLength;
  maxReplyTokens: number;
  modelShortLabel: string;
}

export interface UserTierSnapshot {
  tier: SubscriptionTier;
  rawTier: SubscriptionTier;
  label: string;
  tierExpiresAt: string | null;
  dailyMsgCount: number;
  dailyMsgDate: string;
  /** null when unlimited (shinobi hides backend fair-use cap). */
  dailyLimit: number | null;
  /** null when unlimited (shinobi hides backend fair-use cap). */
  remaining: number | null;
  isUnlimited: boolean;
  limits: TierLimitsSnapshot;
}

export interface EntitlementQuotaInput {
  tier: SubscriptionTier;
  tierExpiresAt: string | null | undefined;
  dailyMsgCount: number;
  dailyMsgDate: string;
}

export const UNLIMITED_OWNER_UIDS: ReadonlySet<string> = new Set([
  "FZgr2VCpEnZq32MP2sOrwvxp9ns1",
]);

export function isUnlimitedOwnerUid(userId: string): boolean {
  return UNLIMITED_OWNER_UIDS.has(userId);
}

export function normalizeTier(raw: unknown): SubscriptionTier {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "kohai") return "kohai";
    if (lower === "shinobi") return "shinobi";
  }
  return "free";
}

export function getUtcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function resolveEffectiveTier(
  tier: SubscriptionTier,
  tierExpiresAt: string | null | undefined,
  nowMs: number = Date.now()
): SubscriptionTier {
  if (tier === "free") return "free";
  if (!tierExpiresAt || typeof tierExpiresAt !== "string" || !tierExpiresAt.trim()) {
    return "free";
  }
  const expMs = Date.parse(tierExpiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return "free";
  }
  return tier;
}

const DAY_MS = 86_400_000;

export function computeGrantExpiry(
  currentTier: SubscriptionTier,
  currentExpiresAt: string | null | undefined,
  nextTier: SubscriptionTier,
  durationDays: number,
  nowMs: number = Date.now()
): string | null {
  if (nextTier === "free" || !Number.isFinite(durationDays) || durationDays <= 0) {
    return null;
  }
  let baseMs = nowMs;
  if (currentTier !== "free" && currentExpiresAt && typeof currentExpiresAt === "string") {
    const parsed = Date.parse(currentExpiresAt);
    if (Number.isFinite(parsed) && parsed > nowMs) {
      baseMs = parsed;
    }
  }
  return new Date(baseMs + durationDays * DAY_MS).toISOString();
}

export function computeQuotaSnapshot(
  record: EntitlementQuotaInput,
  nowMs: number = Date.now()
): UserTierSnapshot {
  const rawTier = normalizeTier(record.tier);
  const tier = resolveEffectiveTier(rawTier, record.tierExpiresAt, nowMs);
  const policy = TIER_POLICIES[tier];
  const today = getUtcDateString(new Date(nowMs));
  const used =
    record.dailyMsgDate === today
      ? Math.max(0, Math.floor(record.dailyMsgCount || 0))
      : 0;
  const isUnlimited = policy.showUnlimited;
  const dailyLimit = isUnlimited ? null : policy.dailyMessageLimit;
  const remaining = isUnlimited
    ? null
    : Math.max(0, policy.dailyMessageLimit - used);

  const effectiveExpiresAt =
    tier === "free" ? null : record.tierExpiresAt?.trim() || null;

  return {
    tier,
    rawTier,
    label: policy.label,
    tierExpiresAt: effectiveExpiresAt,
    dailyMsgCount: used,
    dailyMsgDate: today,
    dailyLimit,
    remaining,
    isUnlimited,
    limits: {
      contextLimit: policy.contextLimit,
      maxPinnedMemories: policy.maxPinnedMemories,
      allowInspector: policy.allowInspector,
      allowMemory: policy.allowMemory,
      allowCustomSystemPrompt: policy.allowCustomSystemPrompt,
      allowAdvancedSamplers: policy.allowAdvancedSamplers,
      allowedReplyLengths: policy.allowedReplyLengths,
      defaultReplyLength: policy.defaultReplyLength,
      maxReplyTokens: policy.maxReplyTokens,
      modelShortLabel: policy.modelShortLabel,
    },
  };
}

export const DEFAULT_FREE_SNAPSHOT: UserTierSnapshot = computeQuotaSnapshot({
  tier: "free",
  tierExpiresAt: null,
  dailyMsgCount: 0,
  dailyMsgDate: "",
});

export interface PlanFeatureRow {
  label: string;
  includedIn: Record<SubscriptionTier, boolean>;
}

/**
 * Single source of truth for the identical checklist shown across
 * Free, Kohai, and Shinobi in both the /chat Plans modal and /subscribe.
 */
export const UNIFIED_PLAN_FEATURES: readonly PlanFeatureRow[] = [
  {
    label: "Characters & personas",
    includedIn: { free: true, kohai: true, shinobi: true },
  },
  {
    label: "Preset writing styles",
    includedIn: { free: true, kohai: true, shinobi: true },
  },
  {
    label: "Chat export & branching",
    includedIn: { free: true, kohai: true, shinobi: true },
  },
  {
    label: "Longer replies",
    includedIn: { free: false, kohai: true, shinobi: true },
  },
  {
    label: "Extended story memory",
    includedIn: { free: false, kohai: true, shinobi: true },
  },
  {
    label: "Inspector & pinned facts",
    includedIn: { free: false, kohai: true, shinobi: true },
  },
  {
    label: "Full reply length control",
    includedIn: { free: false, kohai: false, shinobi: true },
  },
  {
    label: "Our best model & memory",
    includedIn: { free: false, kohai: false, shinobi: true },
  },
  {
    label: "Custom prompt & controls",
    includedIn: { free: false, kohai: false, shinobi: true },
  },
];
