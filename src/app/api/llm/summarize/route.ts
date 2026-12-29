import { NextRequest, NextResponse } from "next/server";
import {
  formatLiveMindForPrompt,
  LiveMindState,
  parseLiveMindState,
} from "@/lib/llm/config";
import { callUtilityLLM } from "@/lib/llm/utility-client";
import {
  getUserTierSnapshot,
  hasMobileTierGrant,
  requireAuthenticatedUid,
} from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

interface SummarizeBody {
  messages: Array<{ role: "USER" | "ASSISTANT"; content: string }>;
  existingSummary: string;
  characterName: string;
  userName: string;
  pinnedMemories?: string[];
  liveState?: LiveMindState | null;
}

function cleanSummaryText(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim().slice(0, 12000);
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  const snapshot = await getUserTierSnapshot(auth, hasMobileTierGrant(req));
  if (!snapshot.limits.allowMemory) {
    return NextResponse.json(
      {
        error: "Long-term summarization requires Kohai or Shinobi plan.",
        code: "TIER_REQUIRED",
      },
      { status: 403 }
    );
  }

  let body: SummarizeBody;
  try {
    body = (await req.json()) as SummarizeBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "No messages available to summarize." },
      { status: 400 }
    );
  }

  const charName = body.characterName?.trim() || "Character";
  const userName = body.userName?.trim() || "User";

  const transcript = body.messages
    .map((m) => `${m.role === "USER" ? userName : charName}: ${m.content.trim()}`)
    .join("\n\n");

  const systemPrompt = [
    "You maintain a concise, factual Long-Term Memory Summary for an ongoing roleplay.",
    "Integrate the existing summary (if any) with the newly provided messages.",
    "Capture key plot events, relationship shifts, conflicts, agreements, locations, items, and unresolved threads.",
    "Write in crisp bullet points or short factual paragraphs (under 450 words). Do NOT invent events or sugarcoat conflicts.",
    "Preserve exact names, promises, and active emotional tension between characters.",
  ].join("\n");

  const pinnedBlock =
    Array.isArray(body.pinnedMemories) && body.pinnedMemories.length > 0
      ? `Pinned Permanent Facts (already stored separately — do NOT waste space repeating static facts unless needed for plot context):\n${body.pinnedMemories
          .slice(0, 40)
          .map((m) => `- ${m.trim()}`)
          .join("\n")}\n\n---\n\n`
      : "";

  const liveBlock = body.liveState
    ? (() => {
        const formatted = formatLiveMindForPrompt(
          parseLiveMindState(body.liveState),
          charName,
          userName
        );
        return formatted ? `Current Live Scene State:\n${formatted}\n\n---\n\n` : "";
      })()
    : "";

  const userPrompt = [
    pinnedBlock,
    liveBlock,
    body.existingSummary?.trim()
      ? `Existing Memory Summary:\n${body.existingSummary.trim()}\n\n---\n\n`
      : "",
    `Messages to integrate:\n${transcript}`,
  ].join("");

  try {
    const utilityRaw = await callUtilityLLM({
      systemPrompt,
      userPrompt,
      signal: req.signal,
      temperature: 0.25,
      maxTokens: 700,
      jsonMode: false,
      timeoutMs: 30000,
    });
    const summary = utilityRaw ? cleanSummaryText(utilityRaw) : "";

    if (!summary) {
      return NextResponse.json(
        { error: "Model returned an empty summary." },
        { status: 502 }
      );
    }

    return NextResponse.json({ summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Summarization failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
