import { NextRequest, NextResponse } from "next/server";
import { LLM_CONFIG, SamplerSettings } from "@/lib/llm/config";
import { getLlmHeaders, getOpenRouterApiKey } from "@/lib/llm/server-config";
import { enforceChatRequestForTier } from "@/lib/tiers/enforce";
import {
  checkAndConsumeChatQuota,
  hasMobileTierGrant,
  requireAuthenticatedUid,
} from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

// Best-effort TTL dedupe for mobile retry IDs; this is process-local and assumes one server instance.
const acceptedClientMessages = new Map<string, number>();
const CLIENT_MESSAGE_ID_TTL_MS = 10 * 60 * 1000;

interface ChatProxyBody {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  samplers?: Partial<SamplerSettings>;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;
  const uid = auth;

  let body: ChatProxyBody;
  try {
    body = (await req.json()) as ChatProxyBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "messages array is required" },
      { status: 400 }
    );
  }

  const clientMessageId = req.headers.get("X-Norys-Client-Message-ID")?.trim();
  const chatId = req.headers.get("X-Norys-Chat-ID")?.trim();
  const now = Date.now();
  for (const [key, acceptedAt] of acceptedClientMessages) {
    if (now - acceptedAt >= CLIENT_MESSAGE_ID_TTL_MS) acceptedClientMessages.delete(key);
  }
  const dedupeKey = clientMessageId && chatId ? `${uid}:${chatId}:${clientMessageId}` : null;
  if (dedupeKey && acceptedClientMessages.has(dedupeKey)) {
    return new Response("data: [DONE]\n\n", {
      status: 200,
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
    });
  }

  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENROUTER_API_KEY is not configured on the server" },
      { status: 500 }
    );
  }

  let quota;
  try {
    quota = await checkAndConsumeChatQuota(uid, hasMobileTierGrant(req));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not verify account quota.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  if (!quota.ok) {
    return NextResponse.json(
      {
        error: quota.error,
        code: quota.code,
        retryAfterSec: quota.retryAfterSec,
        tierSnapshot: quota.snapshot,
      },
      {
        status: quota.status,
        headers: quota.retryAfterSec
          ? { "Retry-After": String(quota.retryAfterSec) }
          : undefined,
      }
    );
  }

  const enforced = enforceChatRequestForTier(
    quota.tier,
    body.messages,
    body.samplers
  );

  try {
    const upstream = await fetch(`${LLM_CONFIG.baseUrl}/chat/completions`, {
      method: "POST",
      headers: getLlmHeaders(apiKey),
      body: JSON.stringify({
        model: enforced.model,
        provider: enforced.provider,
        reasoning: enforced.reasoning,
        messages: enforced.messages,
        stream: true,
        temperature: enforced.samplers.temperature,
        top_p: enforced.samplers.topP,
        min_p: enforced.samplers.minP,
        repetition_penalty: enforced.samplers.repetitionPenalty,
        max_tokens: enforced.samplers.maxTokens,
      }),
      signal: req.signal,
    });

    if (!upstream.ok || !upstream.body) {
      const errorText = await upstream.text().catch(() => "Upstream error");
      return new Response(
        JSON.stringify({
          error: `LLM server returned ${upstream.status}: ${errorText.slice(0, 500)}`,
        }),
        {
          status: upstream.status || 502,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    if (dedupeKey) acceptedClientMessages.set(dedupeKey, Date.now());
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Norys-Tier": quota.snapshot.tier,
        "X-Norys-Daily-Count": String(quota.snapshot.dailyMsgCount),
        "X-Norys-Daily-Remaining":
          quota.snapshot.remaining === null
            ? "unlimited"
            : String(quota.snapshot.remaining),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    const message =
      err instanceof Error ? err.message : "Failed to connect to LLM server";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
