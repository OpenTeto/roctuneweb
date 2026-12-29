import { NextRequest, NextResponse } from "next/server";
import { callUtilityLLM } from "@/lib/llm/utility-client";
import {
  getUserTierSnapshot,
  hasMobileTierGrant,
  requireAuthenticatedUid,
} from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

interface ExtractMemoryBody {
  messages: Array<{ role: "USER" | "ASSISTANT"; content: string }>;
  characterName: string;
  userName: string;
  existingMemories: string[];
  knownProfile?: string;
}

const PLAY_BY_PLAY_NOISE =
  /^[A-Z0-9_'’-]+(?:\s+[A-Z0-9_'’-]+)?\s+(asks|asked|offers|offered|smiles|smiled|looks|looked|nods|nodded|waves|waved|greets|greeted|walks|walked|sits|sat|stands|stood|laughs|laughed|sighs|sighed)\b/i;

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "has",
  "have",
  "had",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "and",
  "or",
  "with",
  "from",
  "by",
  "as",
  "his",
  "her",
  "their",
  "that",
  "this",
  "who",
  "actually",
  "still",
  "very",
  "really",
]);

function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

function isNearDuplicate(note: string, existing: string[]): boolean {
  const wordsA = contentWords(note);
  if (wordsA.length === 0) return true;
  const setA = new Set(wordsA);

  for (const prev of existing) {
    const wordsB = contentWords(prev);
    if (wordsB.length === 0) continue;
    const setB = new Set(wordsB);

    let overlap = 0;
    for (const w of setA) {
      if (setB.has(w)) overlap += 1;
    }
    const minSize = Math.min(setA.size, setB.size);
    if (minSize > 0 && overlap / minSize >= 0.65) {
      return true;
    }
  }
  return false;
}

function isKnownNameTautology(note: string, charName: string, userName: string): boolean {
  const lower = note.toLowerCase();
  if (!/\b(name is|is named|named|called)\b/i.test(lower)) return false;

  const charLower = charName.trim().toLowerCase();
  const userLower = userName.trim().toLowerCase();
  const words = lower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const meaningful = words.filter(
    (w) =>
      ![
        "the",
        "a",
        "an",
        "is",
        "are",
        "name",
        "named",
        "called",
        "his",
        "her",
        "their",
        "s",
        "user",
        "character",
        charLower,
        userLower,
      ].includes(w)
  );
  return meaningful.length === 0;
}

function parseNotes(
  raw: string,
  charName: string,
  userName: string,
  existing: string[]
): string[] {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/im, "")
    .replace(/\s*```\s*$/im, "")
    .trim();

  const tryExtract = (s: string): string[] | null => {
    try {
      const obj = JSON.parse(s);
      if (obj && Array.isArray(obj.notes)) {
        const accepted: string[] = [];
        const rawList = obj.notes
          .filter((n: unknown): n is string => typeof n === "string")
          .map((n: string) =>
            n
              .replace(/^\s*[-*•]\s*/, "")
              .replace(/\r?\n/g, " ")
              .trim()
              .slice(0, 220)
          );

        for (const n of rawList) {
          if (
            n.length > 0 &&
            !PLAY_BY_PLAY_NOISE.test(n) &&
            !isKnownNameTautology(n, charName, userName) &&
            !isNearDuplicate(n, [...existing, ...accepted])
          ) {
            accepted.push(n);
            if (accepted.length >= 2) break;
          }
        }
        return accepted;
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryExtract(cleaned);
  if (direct) return direct;

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) {
    const slice = tryExtract(cleaned.slice(first, last + 1));
    if (slice) return slice;
  }

  return [];
}

async function callUtilityExtract(
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<string | null> {
  return callUtilityLLM({
    systemPrompt,
    userPrompt,
    signal,
    temperature: 0.15,
    maxTokens: 450,
    jsonMode: true,
    timeoutMs: 25000,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  const snapshot = await getUserTierSnapshot(auth, hasMobileTierGrant(req));
  if (!snapshot.limits.allowMemory) {
    return NextResponse.json(
      {
        error: "Memory extraction requires Kohai or Shinobi plan.",
        code: "TIER_REQUIRED",
        notes: [],
      },
      { status: 403 }
    );
  }

  let body: ExtractMemoryBody;
  try {
    body = (await req.json()) as ExtractMemoryBody;
  } catch {
    return NextResponse.json({ notes: [] }, { status: 400 });
  }

  const recentMessages = Array.isArray(body.messages)
    ? body.messages.filter((m) => m?.content?.trim()).slice(-12)
    : [];

  if (recentMessages.length === 0) {
    return NextResponse.json({ notes: [] });
  }

  const charName = body.characterName?.trim() || "Character";
  const userName = body.userName?.trim() || "User";
  const existingList = Array.isArray(body.existingMemories)
    ? body.existingMemories.slice(-40)
    : [];
  const knownProfile = typeof body.knownProfile === "string" ? body.knownProfile.trim().slice(0, 2000) : "";

  const transcript = recentMessages
    .map((m) => `${m.role === "USER" ? userName : charName}: ${m.content.trim()}`)
    .join("\n\n");

  const systemPrompt = [
    "You are a ruthless long-term fact filter for an ongoing roleplay.",
    "DEFAULT TO EMPTY: Return {\"notes\": []} for 80%+ of ordinary conversation turns.",
    "THE 100-MESSAGE TEST: If forgetting a detail 100 messages later would NOT break story continuity, DO NOT record it — return {\"notes\": []}.",
    "STRICTLY FORBIDDEN — NEVER RECORD:",
    `- ${charName}'s or ${userName}'s own known names or tautologies (NEVER write "${charName}'s name is ${charName}" or "${userName}'s name is ${userName}"). Only record a NEW third person's name, a surname, or a newly revealed secret alias.`,
    "- Anything already known in Known Character & User Profile (e.g. character's baseline job/traits or user's starting persona facts) or Existing Memories, even if rephrased.",
    "- Transient scene beats: ordering coffee/food, weather, current clothing, temporary mood, smiling, sitting, asking questions, greetings, or small talk.",
    "ONLY RECORD MAJOR NEW PERMANENT FACTS REVEALED IN THE EXCHANGE:",
    "- Concrete life facts (real job, where they live, medical allergies, family members, deep secrets)",
    "- Major binding promises, confessions, breakups, or permanent relationship/living-arrangement changes",
    "- Significant permanent possessions given/lost, serious injuries, or specific key addresses",
    "Write each note as a static, timeless fact (3 to 10 words, plain English), maximum 2 notes.",
    "Return ONLY valid JSON: {\"notes\": [...]}.",
  ].join("\n");

  const userPrompt = [
    knownProfile
      ? `Known Character & User Profile (already permanent — DO NOT re-pin):\n${knownProfile}\n\n`
      : "",
    existingList.length > 0
      ? `Existing Memories (DO NOT duplicate or rephrase):\n${existingList.map((m) => `- ${m}`).join("\n")}\n\n`
      : "Existing Memories: (none)\n\n",
    `Recent Exchange:\n${transcript}`,
  ].join("");

  try {
    const raw = await callUtilityExtract(
      systemPrompt,
      userPrompt,
      req.signal
    ).catch(() => null);

    if (!raw) {
      return NextResponse.json({ notes: [] });
    }

    const parsedNotes = parseNotes(raw, charName, userName, existingList);
    const maxPinned = snapshot.limits.maxPinnedMemories;
    const cappedNotes =
      maxPinned === null
        ? parsedNotes
        : parsedNotes.slice(0, Math.max(0, maxPinned - existingList.length));

    return NextResponse.json({
      notes: cappedNotes,
    });
  } catch {
    return NextResponse.json({ notes: [] });
  }
}
