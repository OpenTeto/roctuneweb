import "server-only";
import { NextResponse } from "next/server";
import {
  APPWRITE_TABLES,
  extractBearerJwt,
  serverCreateRow,
  serverGetRow,
  ServerRow,
  serverUpdateRow,
  verifyAppwriteJwtUser,
} from "@/lib/appwrite/server";
import {
  computeGrantExpiry,
  computeQuotaSnapshot,
  getUtcDateString,
  isUnlimitedOwnerUid,
  normalizeTier,
  resolveEffectiveTier,
  SubscriptionTier,
  TIER_POLICIES,
  UserTierSnapshot,
} from "@/lib/tiers/config";

export interface EntitlementRecord {
  userId: string;
  tier: SubscriptionTier;
  tierExpiresAt: string | null;
  dailyMsgCount: number;
  dailyMsgDate: string;
  updatedAt: number;
}

/**
 * Launch-only mobile grant gate. This header is spoofable by any HTTP client,
 * not an attestation; we accept that product tradeoff while gated by an
 * explicit server env flag. The JWT still authenticates the user, and the
 * client never chooses its tier. Replace with verified attestation before
 * treating the signal as a security boundary.
 */
export function hasMobileTierGrant(req: Request): boolean {
  return process.env.NORYS_MOBILE_TIER_GRANT === "1" &&
    req.headers.get("X-Norys-Client")?.trim().toLowerCase() === "expo";
}

function rowToEntitlement(row: ServerRow, fallbackUid: string): EntitlementRecord {
  return {
    userId: typeof row.userId === "string" && row.userId ? row.userId : fallbackUid,
    tier: normalizeTier(row.tier),
    tierExpiresAt:
      typeof row.tierExpiresAt === "string" && row.tierExpiresAt.trim()
        ? row.tierExpiresAt.trim()
        : null,
    dailyMsgCount:
      typeof row.dailyMsgCount === "number" && Number.isFinite(row.dailyMsgCount)
        ? Math.max(0, Math.floor(row.dailyMsgCount))
        : 0,
    dailyMsgDate:
      typeof row.dailyMsgDate === "string" ? row.dailyMsgDate.trim() : "",
    updatedAt:
      typeof row.updatedAt === "number" && Number.isFinite(row.updatedAt)
        ? row.updatedAt
        : Date.now(),
  };
}

export async function getOrInitEntitlement(
  userId: string
): Promise<EntitlementRecord> {
  const existing = await serverGetRow(APPWRITE_TABLES.entitlements, userId);
  if (existing) {
    return rowToEntitlement(existing, userId);
  }

  const nowMs = Date.now();
  const initial: EntitlementRecord = {
    userId,
    tier: "free",
    tierExpiresAt: null,
    dailyMsgCount: 0,
    dailyMsgDate: getUtcDateString(new Date(nowMs)),
    updatedAt: nowMs,
  };

  try {
    const created = await serverCreateRow(
      APPWRITE_TABLES.entitlements,
      userId,
      {
        userId: initial.userId,
        tier: initial.tier,
        tierExpiresAt: initial.tierExpiresAt,
        dailyMsgCount: initial.dailyMsgCount,
        dailyMsgDate: initial.dailyMsgDate,
        updatedAt: initial.updatedAt,
      },
      [`read("user:${userId}")`]
    );
    return rowToEntitlement(created, userId);
  } catch {
    // Handle concurrent creation race (409) by re-fetching
    const retried = await serverGetRow(APPWRITE_TABLES.entitlements, userId);
    if (retried) return rowToEntitlement(retried, userId);
    throw new Error("Could not initialize user entitlement record.");
  }
}

export async function getUserTierSnapshot(
  userId: string,
  mobileGrant = false
): Promise<UserTierSnapshot> {
  const record = await getOrInitEntitlement(userId);
  if (isUnlimitedOwnerUid(userId) || mobileGrant) {
    return computeQuotaSnapshot(
      {
        ...record,
        tier: "shinobi",
        tierExpiresAt: mobileGrant
          ? "2099-12-31T23:59:59.000Z"
          : record.tierExpiresAt ?? "2099-12-31T23:59:59.000Z",
      },
      Date.now()
    );
  }
  return computeQuotaSnapshot(record, Date.now());
}

/**
 * Payment-provider-agnostic helper to grant or extend a user's subscription tier.
 * Extends active future expiration if already subscribed; otherwise starts from now.
 */
export async function grantTier(
  userId: string,
  tier: SubscriptionTier,
  durationDays: number
): Promise<UserTierSnapshot> {
  const current = await getOrInitEntitlement(userId);
  const nowMs = Date.now();
  const nextExpiresAt = computeGrantExpiry(
    current.tier,
    current.tierExpiresAt,
    tier,
    durationDays,
    nowMs
  );

  const updatedRow = await serverUpdateRow(
    APPWRITE_TABLES.entitlements,
    userId,
    {
      tier,
      tierExpiresAt: nextExpiresAt,
      updatedAt: nowMs,
    }
  );
  return computeQuotaSnapshot(rowToEntitlement(updatedRow, userId), nowMs);
}

const RATE_WINDOW_MS = 60_000;
const shinobiRateMap = new Map<string, number[]>();

function pruneShinobiRates(nowMs: number): void {
  if (shinobiRateMap.size <= 1000) return;
  for (const [uid, timestamps] of shinobiRateMap.entries()) {
    const fresh = timestamps.filter((t) => nowMs - t < RATE_WINDOW_MS);
    if (fresh.length === 0) {
      shinobiRateMap.delete(uid);
    } else {
      shinobiRateMap.set(uid, fresh);
    }
  }
}

export type ConsumeQuotaResult =
  | {
      ok: true;
      tier: SubscriptionTier;
      snapshot: UserTierSnapshot;
    }
  | {
      ok: false;
      status: 429;
      code: "DAILY_LIMIT" | "FAIR_USE_LIMIT" | "RATE_LIMIT";
      error: string;
      retryAfterSec?: number;
      snapshot: UserTierSnapshot;
    };

export async function checkAndConsumeChatQuota(
  userId: string,
  mobileGrant = false
): Promise<ConsumeQuotaResult> {
  const record = await getOrInitEntitlement(userId);
  const nowMs = Date.now();
  const isOwnerExempt = isUnlimitedOwnerUid(userId);
  const hasMobileGrant = mobileGrant;
  const effectiveTier = isOwnerExempt || hasMobileGrant
    ? "shinobi"
    : resolveEffectiveTier(record.tier, record.tierExpiresAt, nowMs);
  const policy = TIER_POLICIES[effectiveTier];
  const snapshotBefore = computeQuotaSnapshot(
    isOwnerExempt || hasMobileGrant
      ? {
          ...record,
          tier: "shinobi",
          tierExpiresAt: hasMobileGrant
            ? "2099-12-31T23:59:59.000Z"
            : record.tierExpiresAt ?? "2099-12-31T23:59:59.000Z",
        }
      : record,
    nowMs
  );

  // Per-minute sliding window rate limit (Shinobi: 12 req/min; exempt for owner UIDs)
  if (!isOwnerExempt && policy.rateLimitPerMinute !== null) {
    pruneShinobiRates(nowMs);
    const recent = (shinobiRateMap.get(userId) ?? []).filter(
      (t) => nowMs - t < RATE_WINDOW_MS
    );
    if (recent.length >= policy.rateLimitPerMinute) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((RATE_WINDOW_MS - (nowMs - oldest)) / 1000)
      );
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMIT",
        retryAfterSec,
        error:
          "You're sending messages a little too quickly. Please pause a few seconds and try again.",
        snapshot: snapshotBefore,
      };
    }
  }

  // Daily quota check (UTC date rollover; exempt for owner UIDs)
  const today = getUtcDateString(new Date(nowMs));
  const currentCount =
    record.dailyMsgDate === today ? record.dailyMsgCount : 0;

  if (!isOwnerExempt && currentCount >= policy.dailyMessageLimit) {
    if (effectiveTier === "shinobi") {
      return {
        ok: false,
        status: 429,
        code: "FAIR_USE_LIMIT",
        error:
          "Daily fair-use capacity reached. Your access resets automatically at 00:00 UTC.",
        snapshot: snapshotBefore,
      };
    }
    return {
      ok: false,
      status: 429,
      code: "DAILY_LIMIT",
      error: `Daily message limit reached (${policy.dailyMessageLimit}/${policy.dailyMessageLimit}). Upgrade your plan for more daily messages.`,
      snapshot: snapshotBefore,
    };
  }

  // Record sliding window timestamp for rate-limited tiers
  if (!isOwnerExempt && policy.rateLimitPerMinute !== null) {
    const recent = (shinobiRateMap.get(userId) ?? []).filter(
      (t) => nowMs - t < RATE_WINDOW_MS
    );
    recent.push(nowMs);
    shinobiRateMap.set(userId, recent);
  }

  const nextCount = currentCount + 1;
  const updatedRow = await serverUpdateRow(
    APPWRITE_TABLES.entitlements,
    userId,
    {
      dailyMsgCount: nextCount,
      dailyMsgDate: today,
      updatedAt: nowMs,
    }
  );
  const nextRecord = rowToEntitlement(updatedRow, userId);
  const snapshotAfter = computeQuotaSnapshot(
    isOwnerExempt || hasMobileGrant
      ? {
          ...nextRecord,
          tier: "shinobi",
          tierExpiresAt: hasMobileGrant
            ? "2099-12-31T23:59:59.000Z"
            : nextRecord.tierExpiresAt ?? "2099-12-31T23:59:59.000Z",
        }
      : nextRecord,
    nowMs
  );

  return {
    ok: true,
    tier: effectiveTier,
    snapshot: snapshotAfter,
  };
}

export async function requireAuthenticatedUser(
  req: Request
): Promise<{ uid: string; email: string | null } | Response> {
  const jwt = extractBearerJwt(req);
  if (!jwt) {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }
  try {
    return await verifyAppwriteJwtUser(jwt);
  } catch {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }
}

export async function requireAuthenticatedUid(
  req: Request
): Promise<string | Response> {
  const result = await requireAuthenticatedUser(req);
  if (result instanceof Response) return result;
  return result.uid;
}
