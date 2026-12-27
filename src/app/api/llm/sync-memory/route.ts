import { NextRequest, NextResponse } from "next/server";
import {
  EMPTY_LIVE_MIND_STATE,
  LiveMindState,
  normalizeLiveMindState,
  normalizeNpcProfiles,
  NpcProfile,
} from "@/lib/llm/config";
import { callUtilityLLM } from "@/lib/llm/utility-client";
import {
  getUserTierSnapshot,
  hasMobileTierGrant,
  requireAuthenticatedUid,
} from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

interface SyncMemoryBody {
  messages: Array<{ role: "USER" | "ASSISTANT"; content: string }>;
  characterName: string;
  userName: string;
  knownProfile?: string;
  memorySummary?: string;
  existingMemories: Array<{ id: string; text: string; source: "USER" | "AI" }>;
  currentLiveState?: LiveMindState | null;
  allowPinnedMutations?: boolean;
}

const PLAY_BY_PLAY_NOISE =
  /^[A-Z0-9_'’-]+(?:\s+[A-Z0-9_'’-]+)?\s+(asks|asked|offers|offered|smiles|smiled|looks|looked|nods|nodded|waves|waved|greets|greeted|walks|walked|sits|sat|stands|stood|laughs|laughed|sighs|sighed)\b/i;

const EPHEMERAL_PIN_NOISE =
  /\b(right now|at the moment|currently|for now|for tonight|tonight|this evening|this morning|today|just now|on (?:his|her|their) break|is wearing|is holding|is making|is sitting|is standing|is lying|is waiting|is sleeping|is crying|is blushing|is feeling|about to|planning to .{0,24} tonight|in the (?:kitchen|bathroom|bedroom|living room|hallway|cafe|coffee shop))\b/i;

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

function isAlreadyInProfile(note: string, knownProfile: string): boolean {
  if (!knownProfile.trim()) return false;
  const wordsA = contentWords(note);
  if (wordsA.length < 2) return false;
  const profileSet = new Set(contentWords(knownProfile));
  let hits = 0;
  for (const w of wordsA) {
    if (profileSet.has(w)) hits += 1;
  }
  return hits / wordsA.length >= 0.75;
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

function parseSyncJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/im, "")
    .replace(/\s*```\s*$/im, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed === "object") {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function callUtilitySync(
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<string | null> {
  return callUtilityLLM({
    systemPrompt,
    userPrompt,
    signal,
    temperature: 0.15,
    maxTokens: 1100,
    jsonMode: true,
    timeoutMs: 25000,
    validate: (c) => Boolean(parseSyncJson(c)),
  });
}

function isPersonaEchoInUnknown(
  item: string,
  knownProfile: string,
  userName: string
): boolean {
  const lower = item.toLowerCase();
  const userLower = userName.trim().toLowerCase();

  // Extract strictly the "User (...) persona:" block if present
  const personaIdx = knownProfile.toLowerCase().indexOf("user (");
  const userPersonaText =
    personaIdx !== -1 ? knownProfile.slice(personaIdx).toLowerCase() : "";

  if (!userPersonaText) return false;

  // Common persona-sheet traits that should NEVER pollute unknownToChar
  const hasPersonaBoilerplate =
    /\b(dislikes?\s+sex|likes?\s+(?:getting\s+)?(?:care|headpats|hugs|hand-?holding|teasing|flirting)|devoted\s+fan|fanboy|fangirl|extremely\s+shy|very\s+shy|easily\s+(?:flustered|embarrassed)|152\s*cm|petite|25-year-old)\b/i.test(
      lower
    );
  if (hasPersonaBoilerplate) return true;

  // If the item is about the user and most of its content words come straight
  // from the baseline user persona sheet, it's a persona echo, not a plot secret.
  if (userLower && lower.includes(userLower)) {
    const words = contentWords(item).filter((w) => w !== userLower);
    if (words.length >= 2) {
      const personaWords = new Set(contentWords(userPersonaText));
      let hits = 0;
      for (const w of words) {
        if (personaWords.has(w)) hits += 1;
      }
      if (hits / words.length >= 0.7) {
        return true;
      }
    }
  }
  return false;
}

function mergeStringListUnique(
  base: string[] | undefined,
  incoming: string[] | undefined,
  maxItems: number
): string[] {
  const result = [...(base ?? [])];
  for (const item of incoming ?? []) {
    const clean = item.trim();
    if (!clean) continue;
    if (!isNearDuplicate(clean, result)) {
      result.push(clean);
    }
    if (result.length >= maxItems) break;
  }
  return result.slice(0, maxItems);
}

function mergeNpcProfiles(
  existing: NpcProfile[],
  incomingRaw: unknown,
  charName: string,
  userName: string,
  knownProfile: string,
  allowPinned: boolean
): NpcProfile[] {
  const normMain = charName
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+-\s+.*$/g, "")
    .trim()
    .toLowerCase();
  const mainTokens = normMain.split(/\s+/).filter((t) => t.length >= 2);
  const mainFirst = mainTokens[0] || normMain;
  const mainLast = mainTokens[mainTokens.length - 1] || normMain;
  const normUser = userName.trim().toLowerCase();
  const userFirst = normUser.split(/\s+/)[0] || normUser;

  const isExcluded = (name: string) => {
    const n = name.trim().toLowerCase();
    return (
      !n ||
      n === normMain ||
      n === mainFirst ||
      n === mainLast ||
      n === normUser ||
      n === userFirst
    );
  };

  const rawByKey = new Map<string, Record<string, unknown>>();
  if (Array.isArray(incomingRaw)) {
    for (const item of incomingRaw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.name === "string" && rec.name.trim()) {
        rawByKey.set(rec.name.trim().toLowerCase(), rec);
      }
    }
  }

  const incoming = normalizeNpcProfiles(incomingRaw, 6).filter(
    (p) => !isExcluded(p.name)
  );
  if (incoming.length === 0) {
    return existing.filter((p) => !isExcluded(p.name));
  }

  const byKey = new Map<string, NpcProfile>();
  for (const prev of existing) {
    if (isExcluded(prev.name)) continue;
    byKey.set(prev.name.trim().toLowerCase(), prev);
  }
  for (const next of incoming) {
    const key = next.name.trim().toLowerCase();
    const prev = byKey.get(key);
    const rawRec = rawByKey.get(key);

    const hasIncomingKnows = rawRec ? Array.isArray(rawRec.knows) : false;
    const hasIncomingUnknown = rawRec ? Array.isArray(rawRec.unknown) : false;
    const hasIncomingPinned = rawRec ? Array.isArray(rawRec.pinned) : false;
    const hasIncomingRel =
      rawRec && typeof rawRec.relationship === "string" && rawRec.relationship.trim().length > 0;

    const filteredIncomingUnknown = (next.unknown ?? []).filter(
      (item) => !isPersonaEchoInUnknown(item, knownProfile, userName)
    );
    const filteredIncomingPinned = (next.pinned ?? []).filter(
      (item) =>
        !PLAY_BY_PLAY_NOISE.test(item) &&
        !EPHEMERAL_PIN_NOISE.test(item) &&
        !isKnownNameTautology(item, charName, userName) &&
        !isAlreadyInProfile(item, knownProfile)
    );

    if (!prev) {
      const created: NpcProfile = {
        name: next.name,
        role: next.role,
        personality: next.personality,
        appearance: next.appearance,
        ...(hasIncomingRel && next.relationship
          ? { relationship: next.relationship }
          : {}),
        ...(next.knows && next.knows.length > 0 ? { knows: next.knows } : {}),
        ...(filteredIncomingUnknown.length > 0
          ? { unknown: filteredIncomingUnknown }
          : {}),
        ...(allowPinned && filteredIncomingPinned.length > 0
          ? { pinned: filteredIncomingPinned }
          : {}),
      };
      byKey.set(key, created);
    } else {
      const nextKnows = hasIncomingKnows
        ? (next.knows ?? []).slice(0, 50)
        : prev.knows ?? [];
      const nextUnknown = hasIncomingUnknown
        ? filteredIncomingUnknown.slice(0, 50)
        : (prev.unknown ?? []).filter(
            (item) => !isPersonaEchoInUnknown(item, knownProfile, userName)
          );
      const nextPinned =
        allowPinned && hasIncomingPinned
          ? mergeStringListUnique(prev.pinned, filteredIncomingPinned, 50)
          : prev.pinned ?? [];
      const nextRel = hasIncomingRel
        ? next.relationship || prev.relationship
        : prev.relationship;

      byKey.set(key, {
        name: prev.name,
        role: next.role || prev.role,
        personality: next.personality || prev.personality,
        appearance: next.appearance || prev.appearance,
        ...(nextRel ? { relationship: nextRel } : {}),
        ...(nextKnows.length > 0 ? { knows: nextKnows } : {}),
        ...(nextUnknown.length > 0 ? { unknown: nextUnknown } : {}),
        ...(nextPinned.length > 0 ? { pinned: nextPinned } : {}),
      });
    }
  }
  return Array.from(byKey.values()).slice(0, 6);
}

const systemPromptLines = [
  "You are the Continuity, NPC-Profiles & Hidden-Secrets Director for an ongoing roleplay.",
  "Track ONLY enduring facts, active side-character profiles with isolated per-character knowledge, and genuine story secrets; let the main model handle mood and pacing.",
  "CRITICAL PRIVATE-VS-SHARED RULE:",
  "- If a fact was revealed in FRONT OF BOTH {char} and a side character (same room / both heard it), it is SHARED — put it in pinnedAdd (if lasting), NEVER in charKnows or any NPC's knows array!",
  "- knows (charKnows or npc.knows) is STRICTLY for PRIVATE facts that ONLY that single character learned/witnessed while the other character(s) were NOT present or did NOT hear it.",
  "1) charKnows (default []):",
  "   - ONLY private facts/secrets that {char} knows and side characters do NOT know yet. NEVER put shared facts or baseline profile traits here.",
  "2) unknownToChar (default [] when none):",
  "   - ONLY concrete plot secrets, lies, hidden identities, or unexplained mysteries actually introduced in the STORY DIALOGUE that {char} genuinely does NOT know yet.",
  "   - STRICTLY FORBIDDEN in unknownToChar: NEVER copy baseline traits, preferences, likes/dislikes, height, age, shyness, or fandom notes from the User Persona sheet! If a trait is obvious in chat (e.g. blushing/shyness) or just a persona preference, do NOT add it — and REMOVE it if it is already in Current Unknowns.",
  "   - Also remove any item once revealed in dialogue or no longer relevant to the active story arc.",
  "3) characters (max 6 side-character/NPC profiles; exclude {char} and {user}):",
  "   - Whenever a named side character/NPC actually appears, speaks, or plays a recurring role in the chat, create or update a concise profile for them so the main model keeps their voice, relationship, and private knowledge separate from {char} and other NPCs.",
  "   - NEVER include {char}, {user}, unnamed extras (\"Cashier\", \"Man\"), or list labels (\"One\", \"Two\").",
  "   - Each profile:",
  '     {"name":"Sakura","role":"short role (<=6 words)","personality":"traits/voice (<=14 words)","appearance":"brief visual anchor (<=10 words)","relationship":"current dynamic toward {user} and {char} (<=12 words)","knows":["private fact ONLY this NPC knows"],"unknown":["plot secret THIS NPC does NOT know yet"],"pinned":["lasting canon fact specific to THIS NPC"]}',
  "   - relationship: track how THIS character feels about / treats {user} (and {char} if relevant). Update only when the dynamic shifts.",
  "   - knows (default []): STRICTLY private secrets/facts told to or witnessed by THIS character alone that {char} and others do NOT know.",
  "   - unknown (default []): concrete plot secrets THIS specific character does NOT know yet. Remove an item once this NPC learns it. NEVER put User Persona baseline traits here.",
  "   - pinned (default []; only add lasting facts when allowPinnedMutations is true): enduring serious canon facts specifically tied to this NPC (allergy, promise, past debt, relationship tie). NEVER pin throwaway jokes, roasts, teasing lines (e.g. 'sad cardigans'), or temporary moods/rooms.",
  "   - Preserve existing NPCs and their existing memory arrays from Current Side Characters unless a fact was clearly revealed/invalidated or violated the private-vs-shared rule.",
  "4) pinnedAdd (0 to 1 lasting canon fact for the shared story, ONLY when allowPinnedMutations is true):",
  "   - Pin enduring plot-critical facts known to everyone in the room (e.g. a major reveal heard by all characters). Skip trivial chatter.",
  "   - THE 2-WEEK TEST: Only pin a fact that is permanently true and story-critical two weeks later in a completely different location.",
  "   - STRICTLY FORBIDDEN in pinnedAdd: jokes/roasts, current location/room, current activity, clothing/temporary item, tonight/today-only plans, moods, play-by-play actions, known name tautologies, or anything already in Known Profile or Pinned Memories.",
  "5) pinnedReplace (0 to 3 updates to EXISTING [AI] pinned memories ONLY, when allowPinnedMutations is true):",
  "   - Use ONLY when an existing [AI] pinned fact has changed. Never touch [USER - LOCKED] items or invent fake IDs.",
  "",
  "Respond ONLY with valid JSON matching:",
  '{"charKnows":[],"unknownToChar":[],"characters":[{"name":"...","role":"...","personality":"...","appearance":"...","relationship":"...","knows":[],"unknown":[],"pinned":[]}],"pinnedAdd":[],"pinnedReplace":[{"id":"...","text":"..."}]}',
];

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  const snapshot = await getUserTierSnapshot(auth, hasMobileTierGrant(req));
  if (!snapshot.limits.allowMemory) {
    return NextResponse.json(
      {
        error: "Memory sync requires Kohai or Shinobi plan.",
        code: "TIER_REQUIRED",
        liveState: EMPTY_LIVE_MIND_STATE,
        pinnedAdd: [],
        pinnedReplace: [],
      },
      { status: 403 }
    );
  }

  let body: SyncMemoryBody;
  try {
    body = (await req.json()) as SyncMemoryBody;
  } catch {
    return NextResponse.json(
      {
        liveState: EMPTY_LIVE_MIND_STATE,
        pinnedAdd: [],
        pinnedReplace: [],
      },
      { status: 400 }
    );
  }

  const recentMessages = Array.isArray(body.messages)
    ? body.messages.filter((m) => m?.content?.trim()).slice(-12)
    : [];

  const currentLive = normalizeLiveMindState(body.currentLiveState);

  if (recentMessages.length === 0) {
    return NextResponse.json({
      liveState: currentLive,
      pinnedAdd: [],
      pinnedReplace: [],
    });
  }

  const charName = body.characterName?.trim() || "Character";
  const userName = body.userName?.trim() || "User";
  const existingMemories = Array.isArray(body.existingMemories)
    ? body.existingMemories
        .filter((m) => m && typeof m.id === "string" && typeof m.text === "string" && m.text.trim())
        .slice(-45)
    : [];
  const allowPinned = body.allowPinnedMutations !== false;
  const knownProfile =
    typeof body.knownProfile === "string" ? body.knownProfile.trim().slice(0, 2000) : "";
  const memorySummary =
    typeof body.memorySummary === "string" ? body.memorySummary.trim().slice(0, 3500) : "";

  const transcript = recentMessages
    .map((m) => `${m.role === "USER" ? userName : charName}: ${m.content.trim()}`)
    .join("\n\n");

  const systemPrompt = systemPromptLines
    .map((line) => line.replace(/\{char\}/g, charName).replace(/\{user\}/g, userName))
    .join("\n");

  const pinnedBlock =
    existingMemories.length > 0
      ? existingMemories
          .map(
            (m) =>
              `[id=${m.id} | ${m.source === "USER" ? "USER - LOCKED" : "AI"}] ${m.text.trim()}`
          )
          .join("\n")
      : "(none yet)";

  const userPrompt = [
    `allowPinnedMutations: ${allowPinned ? "true" : "false"}`,
    knownProfile
      ? `Baseline Character/User Profile (DO NOT copy into unknownToChar or pinnedAdd):\n${knownProfile}`
      : "",
    memorySummary ? `Long-Term Story Summary (older plot history):\n${memorySummary}` : "",
    `Current Pinned Memories:\n${pinnedBlock}`,
    `Current Side Characters:\n${JSON.stringify(currentLive.characters)}`,
    `Current Private Knowledge of ${charName}:\n${JSON.stringify(currentLive.charKnows)}`,
    `Current Unknowns to ${charName}:\n${JSON.stringify(currentLive.unknownToChar)}`,
    `Recent Messages:\n${transcript}`,
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  try {
    const rawContent = await callUtilitySync(
      systemPrompt,
      userPrompt,
      req.signal
    ).catch(() => null);

    if (!rawContent) {
      return NextResponse.json({
        liveState: currentLive,
        pinnedAdd: [],
        pinnedReplace: [],
      });
    }

    const parsed = parseSyncJson(rawContent);
    if (!parsed) {
      return NextResponse.json({
        liveState: currentLive,
        pinnedAdd: [],
        pinnedReplace: [],
      });
    }

    const aiById = new Map(
      existingMemories.filter((m) => m.source === "AI").map((m) => [m.id, m])
    );

    const pinnedReplace: Array<{ id: string; text: string }> = [];
    const seenReplaceIds = new Set<string>();
    if (allowPinned && Array.isArray(parsed.pinnedReplace)) {
      for (const item of parsed.pinnedReplace) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === "string" ? rec.id.trim() : "";
        const text =
          typeof rec.text === "string"
            ? rec.text.replace(/^\s*[-*•]\s*/, "").replace(/\r?\n/g, " ").trim().slice(0, 220)
            : "";
        const existing = aiById.get(id);
        if (
          existing &&
          !seenReplaceIds.has(id) &&
          text &&
          text !== existing.text.trim() &&
          !PLAY_BY_PLAY_NOISE.test(text) &&
          !isKnownNameTautology(text, charName, userName)
        ) {
          seenReplaceIds.add(id);
          pinnedReplace.push({ id, text });
          if (pinnedReplace.length >= 3) break;
        }
      }
    }

    const existingTexts = existingMemories.map((m) => m.text);
    const replacedTexts = pinnedReplace.map((r) => r.text);
    const pinnedAdd: string[] = [];

    const maxPinned = snapshot.limits.maxPinnedMemories;
    const remainingPinnedSlots =
      maxPinned === null
        ? Infinity
        : Math.max(0, maxPinned - existingMemories.length);

    if (allowPinned && remainingPinnedSlots > 0 && Array.isArray(parsed.pinnedAdd)) {
      for (const rawNote of parsed.pinnedAdd) {
        if (typeof rawNote !== "string") continue;
        const clean = rawNote
          .replace(/^\s*[-*•]\s*/, "")
          .replace(/\r?\n/g, " ")
          .trim()
          .slice(0, 220);
        if (
          clean &&
          !PLAY_BY_PLAY_NOISE.test(clean) &&
          !EPHEMERAL_PIN_NOISE.test(clean) &&
          !isKnownNameTautology(clean, charName, userName) &&
          !isAlreadyInProfile(clean, knownProfile) &&
          !isNearDuplicate(clean, [...existingTexts, ...replacedTexts, ...pinnedAdd])
        ) {
          pinnedAdd.push(clean);
          if (pinnedAdd.length >= Math.min(1, remainingPinnedSlots)) break;
        }
      }
    }

    const rawCharKnows =
      parsed.charKnows ??
      (parsed.liveState && typeof parsed.liveState === "object"
        ? (parsed.liveState as Record<string, unknown>).charKnows
        : undefined) ??
      currentLive.charKnows;
    const filteredCharKnows = Array.isArray(rawCharKnows)
      ? rawCharKnows.filter(
          (item): item is string =>
            typeof item === "string" &&
            !isPersonaEchoInUnknown(item, knownProfile, userName)
        )
      : [];

    const rawUnknowns =
      parsed.unknownToChar ??
      (parsed.liveState && typeof parsed.liveState === "object"
        ? (parsed.liveState as Record<string, unknown>).unknownToChar
        : undefined) ??
      currentLive.unknownToChar;
    const filteredUnknowns = Array.isArray(rawUnknowns)
      ? rawUnknowns.filter(
          (item): item is string =>
            typeof item === "string" &&
            !isPersonaEchoInUnknown(item, knownProfile, userName)
        )
      : [];

    const rawCharacters =
      parsed.characters ??
      (parsed.liveState && typeof parsed.liveState === "object"
        ? (parsed.liveState as Record<string, unknown>).characters
        : undefined);
    const mergedCharacters = mergeNpcProfiles(
      currentLive.characters,
      rawCharacters,
      charName,
      userName,
      knownProfile,
      allowPinned
    );

    const nextLive = normalizeLiveMindState({
      charKnows: filteredCharKnows,
      unknownToChar: filteredUnknowns,
      characters: mergedCharacters,
    });
    nextLive.updatedAt = Date.now();

    return NextResponse.json({
      liveState: nextLive,
      pinnedAdd,
      pinnedReplace,
    });
  } catch {
    return NextResponse.json({
      liveState: currentLive,
      pinnedAdd: [],
      pinnedReplace: [],
    });
  }
}
