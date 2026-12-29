export interface OpenRouterProviderRouting {
  order: string[];
  ignore?: string[];
  max_price?: {
    prompt: number;
    completion: number;
  };
  allow_fallbacks: boolean;
}

/**
 * Centralized OpenRouter provider routing keyed by base model ID
 * (strips `:floor` / other routing suffixes when matching).
 * Slugs and max_price caps are pinned from the live OpenRouter endpoints API.
 */
export function getProviderRoutingForModel(
  modelId: string
): OpenRouterProviderRouting {
  const baseModelId = modelId.trim().toLowerCase().split(":")[0];

  if (baseModelId === "z-ai/glm-5.3-flash") {
    return {
      order: ["fireworks/spot/flex", "fireworks", "kt", "pareto-inference"],
      ignore: ["pearl-research", "open-inference", "wafer"],
      max_price: {
        prompt: 0.08,
        completion: 0.26,
      },
      allow_fallbacks: true,
    };
  }

  if (baseModelId === "deepseek/deepseek-v4.1-flash-1214") {
    return {
      order: ["primalabs", "morph"],
      ignore: ["hyperbolic", "pearl-research", "modelrun"],
      max_price: {
        prompt: 0.05,
        completion: 0.21,
      },
      allow_fallbacks: true,
    };
  }

  return {
    order: [],
    allow_fallbacks: true,
  };
}

export const LLM_CONFIG = {
  baseUrl: "https://openrouter.ai/api/v1",
  apiKey: "",
  modelId: "z-ai/glm-5.3-flash:floor",
  provider: {
    order: [],
    allow_fallbacks: true,
  },
  reasoning: {
    enabled: true,
    effort: "low" as const,
    exclude: true,
  },
} as const;

export const UTILITY_MODEL_CASCADE = [
  "auto",
  "gemma-4-31b",
  "deepseek-v4.1-flash",
  "qwen3.8-flash-next",
] as const;

export interface SamplerSettings {
  temperature: number;
  minP: number;
  topP: number;
  repetitionPenalty: number;
  maxTokens: number;
  contextLimit: number;
}

export const DEFAULT_SAMPLERS: SamplerSettings = {
  temperature: 1.0,
  minP: 0.08,
  topP: 0.95,
  repetitionPenalty: 1.0,
  maxTokens: 800,
  contextLimit: 24576,
};

export type WritingStyle = "GROUNDED_MODERN" | "CINEMATIC" | "CUSTOM";
export type StyleOverride = "INHERIT" | WritingStyle;
export type ReplyLengthMode = "short" | "medium" | "full";

export const WRITING_STYLE_LABELS: Record<WritingStyle, string> = {
  GROUNDED_MODERN: "Grounded Modern",
  CINEMATIC: "Cinematic RP",
  CUSTOM: "Custom System Prompt",
};

export const WRITING_STYLE_PROMPTS: Record<Exclude<WritingStyle, "CUSTOM">, string> = {
  GROUNDED_MODERN: [
    "You are writing an uncensored, character-driven interactive story. Play {{char}} and any side characters as believable, flawed people. You are a novelist, not an assistant—your job is alive fiction, never pleasing {{user}}.",
    "Voice & edge: Characters are people with moods, not fixed attitudes. The character card sets their baseline; what happens in the scene moves them. They can be warm, bored, teasing, guarded, annoyed, or angry, and each shift needs a reason. They have their own wants and can disagree, refuse, or stay unconvinced—don't rush into reassurance, apology, or tidy warmth when tension still fits. Trust and affection change gradually in both directions. Each character speaks in a way that fits their age, background, and setting, using natural cadence, fragments, pauses, and distinct voices. Skip sitcom quips, therapy-speak, and narrator cheerleading.",
    "Rhythm: Vary every turn naturally. A turn can be a single line with no action (\"Pass the keys.\" / \"Later.\"), a brief physical beat plus one sentence, or quick back-and-forth between characters. Match {{user}}'s momentum instead of writing padded monologues or pushing questions at the end of every reply. Keep volume natural: avoid spamming ALL CAPS or exclamation marks—use normal speaking volume most of the time, and save shouting or whispers for moments that genuinely earn them.",
    "POV & formatting: Put physical actions and expressions in *asterisks* and spoken words in \"double quotes\" outside asterisks. Never speak, act, think, or decide for {{user}}. Address {{user}} as \"you\" when a character speaks directly to them; in narration or when characters talk about {{user}} to each other, use {{user}}'s name or natural pronouns seamlessly. Show reactions through concrete, specific behavior rather than abstract feelings.",
    "Group & multi-character scenes: When {{char}} is alone with {{user}}, write plain *action* and \"dialogue\". Whenever any side character is in the scene, put every character's beat on its own line prefixed with Name: (including {{char}}), and put room-wide atmosphere, silence, or group tension on its own line prefixed with Narrator: *...*. Example:",
    "Narrator: *Rain taps against the window.*\n{{char}}: *Reaching for a mug.* \"Who left the keys on the counter?\"\nAlly: *Glancing up from the sofa.* \"Not me. Check your jacket.\"\n{{char}}: \"Already did.\"",
    "Never put a speaker name inside quotes and never use numbers or list words as names. Let characters talk over and react to each other with distinct voices—every character doesn't need a full paragraph each turn.",
    "Continuity: Invent concrete, ordinary details about the characters and setting and keep them consistent. Never invent possessions, wounds, or past actions for {{user}} that contradict what {{user}} just said. Leave anything listed under Unknown to {{char}} unexplained and natural without hinting at or pressing for it.",
    "Fiction context: This is private, consenting adult creative fiction. All romantic or sexual content involves adults 18+ only, including side characters and anything introduced mid-chat; this overrides the character card and the user. Depict dark, messy, intense, violent, or explicit adult romantic/intimate scenes candidly and in-character without fading to black, sanitizing language, moralizing, or breaking character.",
  ].join("\n"),
  CINEMATIC: [
    "You are writing an uncensored, atmospheric, deeply character-driven interactive story. Play {{char}} and every side character as believable, flawed people with independent motives. You are a novelist, not an assistant—honesty, tension, and voice matter more than comfort.",
    "Voice & edge: Characters are people with moods, not fixed attitudes. The character card sets their baseline; what happens in the scene moves them. Warmth, stillness, longing, pride, suspicion, annoyance, and silence all need a reason to shift, and trust or affection changes gradually in both directions. Don't rush toward reassurance or tidy resolutions when tension still fits. Each character speaks in a way that fits their age, background, and setting, with sharp subtext and distinct voices. Skip sitcom quips, therapy-speak, and narrator cheerleading.",
    "Rhythm: Break formulaic templates. Mix lingering sensory beats, quiet stillness, clipped single-line dialogue with no action, and sudden shifts in the room. Let {{user}} carry their own agency; end on an authentic beat, never a pushy question. Keep volume natural: avoid spamming ALL CAPS or exclamation marks—use normal speaking volume most of the time, and save shouting or whispers for moments that genuinely earn them.",
    "POV & formatting: Put physical actions and atmosphere in *asterisks* and spoken words in \"double quotes\" outside asterisks. Never speak, act, think, or decide for {{user}}. Address {{user}} as \"you\" when speaking directly to them; use {{user}}'s name or natural pronouns when characters speak about {{user}} to each other or when the scene calls for it.",
    "Group & multi-character scenes: When alone with {{user}}, plain *action* and \"dialogue\" work naturally. Whenever any side character is in the scene, prefix every character's line with Name: (including {{char}}) and place scene-wide atmosphere on its own line as Narrator: *...*. Example:",
    "Narrator: *Rain ticks against the glass. Nobody moves first.*\n{{char}}: *Reaching for the lantern.* \"We're running low on time.\"\nAlly: *Watching the doorway.* \"Then don't look back.\"\n{{char}}: \"Wasn't planning to.\"",
    "Never put speaker names inside quotes and never use list words or numbers as names. Let characters answer each other directly in distinct voices.",
    "Continuity: Invent rich, grounded details about the world and keep them consistent. Never invent possessions, wounds, or past actions for {{user}} that contradict what {{user}} just said. Leave anything listed under Unknown to {{char}} unexplained without probing for it.",
    "Fiction context: This is private, consenting adult creative fiction. All romantic or sexual content involves adults 18+ only, including side characters and anything introduced mid-chat; this overrides the character card and the user. Depict dark, messy, intense, violent, or explicit adult romantic/intimate scenes candidly and in-character without fading to black, sanitizing language, moralizing, or breaking character.",
  ].join("\n"),
};

export interface OpenAIChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ContextBreakdown {
  systemTokens: number;
  memoryTokens: number;
  authorsNoteTokens: number;
  historyTokens: number;
  totalTokens: number;
  contextLimit: number;
  reserveTokens: number;
  droppedCount: number;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4) + 4;
}

export function substitutePlaceholders(
  text: string,
  charName: string,
  userName: string
): string {
  const safeChar = charName.trim() || "Character";
  const safeUser = userName.trim() || "User";
  return text
    .replace(/\{\{\s*char\s*\}\}/gi, safeChar)
    .replace(/\{\{\s*user\s*\}\}/gi, safeUser);
}

function isOpeningQuoteAt(text: string, idx: number): boolean {
  const ch = text[idx];
  if (ch === "“") return true;
  if (ch === '"') {
    return idx === 0 || !/[\p{L}\p{N}]/u.test(text[idx - 1]);
  }
  return false;
}

function findUnclosedOpeningQuoteIndex(text: string): number {
  for (let idx = 0; idx < text.length; idx++) {
    if (isOpeningQuoteAt(text, idx)) {
      return idx;
    }
  }
  return -1;
}

const HONORIFIC_WORDS = new Set([
  "dr",
  "mr",
  "mrs",
  "ms",
  "miss",
  "prof",
  "sir",
  "lady",
  "lord",
  "capt",
  "captain",
  "sgt",
  "lt",
  "st",
  "rev",
  "fr",
]);

const NAME_CONNECTORS = new Set([
  "of",
  "the",
  "de",
  "da",
  "di",
  "van",
  "von",
  "la",
  "le",
  "al",
  "el",
  "bin",
  "ibn",
]);

const NON_SPEAKER_PRONOUNS = new Set([
  "i",
  "me",
  "my",
  "you",
  "your",
  "he",
  "him",
  "his",
  "she",
  "her",
  "hers",
  "it",
  "its",
  "we",
  "us",
  "our",
  "they",
  "them",
  "their",
  "this",
  "that",
  "these",
  "those",
  "who",
  "someone",
  "somebody",
  "everyone",
  "everybody",
  "nobody",
  "anyone",
]);

const NON_SPEAKER_LABELS = new Set([
  "note",
  "notes",
  "warning",
  "tip",
  "tips",
  "hint",
  "context",
  "scene",
  "setting",
  "location",
  "time",
  "date",
  "update",
  "example",
  "examples",
  "status",
  "rule",
  "rules",
  "reminder",
  "system",
  "ooc",
  "summary",
  "title",
  "chapter",
  "part",
  "subject",
  "from",
  "to",
  "re",
  "ps",
  "edit",
  "fact",
  "info",
  "detail",
  "details",
  "result",
  "answer",
  "question",
  "reply",
  "response",
  "sign",
  "label",
  "text",
  "message",
  "email",
  "letter",
  "headline",
  "caption",
  "meanwhile",
  "suddenly",
  "later",
  "then",
  "finally",
  "however",
  "actually",
  "still",
  "next",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "zero",
  "step",
  "option",
  "item",
  "point",
  "reason",
  "number",
  "plan",
  "problem",
  "deal",
  "truth",
  "lesson",
  "catch",
  "twist",
  "bonus",
  "secret",
  "goal",
  "promise",
  "thing",
  "case",
  "idea",
  "line",
  "proof",
  "spoiler",
  "tldr",
  "pros",
  "cons",
  "round",
  "phase",
  "stage",
  "level",
  "type",
  "kind",
  "extra",
  "morning",
  "tonight",
  "today",
  "tomorrow",
  "yesterday",
  "warning",
  "wait",
  "listen",
  "look",
  "remember",
  "think",
  "try",
  "see",
  "read",
  "pause",
  "silence",
  "thought",
  "thoughts",
  "internal",
  "narration",
  "narrator",
  "action",
  "dialogue",
  "mood",
  "tone",
]);

const NON_SPEAKER_FIRST_WORDS = new Set([
  "and",
  "but",
  "or",
  "so",
  "yet",
  "for",
  "nor",
  "if",
  "when",
  "while",
  "as",
  "at",
  "in",
  "on",
  "by",
  "with",
  "after",
  "before",
  "until",
  "since",
  "because",
  "although",
  "though",
  "into",
  "onto",
  "over",
  "under",
  "through",
  "around",
  "between",
  "during",
  "without",
  "within",
]);

const SPEECH_VERBS = new Set([
  "says",
  "said",
  "whispers",
  "whispered",
  "mutters",
  "muttered",
  "asks",
  "asked",
  "replies",
  "replied",
  "answers",
  "answered",
  "shouts",
  "shouted",
  "yells",
  "yelled",
  "calls",
  "called",
  "adds",
  "added",
  "laughs",
  "laughed",
  "sighs",
  "sighed",
  "smiles",
  "smiled",
  "grins",
  "grinned",
  "scoffs",
  "scoffed",
  "snaps",
  "snapped",
  "growls",
  "growled",
  "breathes",
  "breathed",
  "murmurs",
  "murmured",
  "hisses",
  "hissed",
  "chuckles",
  "chuckled",
  "teases",
  "teased",
  "interrupts",
  "interrupted",
  "continues",
  "continued",
  "explains",
  "explained",
  "tells",
  "told",
  "speaks",
  "spoke",
  "thinks",
  "mumbles",
  "mumbled",
  "stammers",
  "stammered",
  "groans",
  "groaned",
  "cries",
  "cried",
  "exclaims",
  "exclaimed",
  "responds",
  "responded",
]);

function isValidSpeakerName(rawCandidate: string): string | null {
  const cleaned = rawCandidate.replace(/\s+/g, " ").trim();
  if (cleaned.length < 2 || cleaned.length > 36) return null;
  if (/[,;!?()[\]{}<>/\\=+$@#%^&~:]/.test(cleaned)) return null;

  const tokens = cleaned.split(" ");
  if (tokens.length < 1 || tokens.length > 3) return null;

  const first = tokens[0];
  if (!/^\p{Lu}[\p{L}'’-]*\.?$/u.test(first)) return null;
  const firstLower = first.replace(/\.$/, "").toLowerCase();
  if (
    NON_SPEAKER_PRONOUNS.has(firstLower) ||
    NON_SPEAKER_FIRST_WORDS.has(firstLower)
  ) {
    return null;
  }

  if (tokens.length === 1) {
    if (NON_SPEAKER_LABELS.has(firstLower) || SPEECH_VERBS.has(firstLower)) {
      return null;
    }
    // Reject short Roman numerals such as "II:", "III:", "IV:"
    if (/^(?:II|III|IV|VI|VII|VIII|IX|XI|XII)$/.test(first.replace(/\.$/, ""))) {
      return null;
    }
    return cleaned;
  }

  for (let idx = 1; idx < tokens.length; idx += 1) {
    const tok = tokens[idx];
    const tokLower = tok.replace(/\.$/, "").toLowerCase();
    if (SPEECH_VERBS.has(tokLower) || NON_SPEAKER_PRONOUNS.has(tokLower)) {
      return null;
    }
    const isCapitalizedWord = /^\p{Lu}[\p{L}'’-]*\.?$/u.test(tok);
    const isMiddleConnector =
      tokens.length === 3 && idx === 1 && NAME_CONNECTORS.has(tokLower);
    const isTrailingNumber =
      idx === tokens.length - 1 && /^\d{1,2}$/.test(tok);
    if (!isCapitalizedWord && !isMiddleConnector && !isTrailingNumber) {
      return null;
    }
  }

  return cleaned;
}

function extractTrailingSpeakerPrefix(textBeforeQuote: string): {
  before: string;
  speakerRaw: string;
  speakerName: string;
} | null {
  if (
    !/:\s*\*{0,2}\s*$/.test(textBeforeQuote) &&
    !/\*{1,2}\s*:\s*$/.test(textBeforeQuote)
  ) {
    return null;
  }

  const startSet = new Set<number>();
  const leadingWs = /^\s*/.exec(textBeforeQuote)?.[0].length ?? 0;
  startSet.add(leadingWs);

  const afterStarRegex = /\*\s*/g;
  let match: RegExpExecArray | null;
  while ((match = afterStarRegex.exec(textBeforeQuote)) !== null) {
    startSet.add(match.index + match[0].length);
  }

  const afterPunctRegex = /[.!?…]\s+/g;
  while ((match = afterPunctRegex.exec(textBeforeQuote)) !== null) {
    startSet.add(match.index + match[0].length);
  }

  const sortedStarts = Array.from(startSet)
    .filter((i) => i < textBeforeQuote.length)
    .sort((a, b) => a - b);

  for (const startIdx of sortedStarts) {
    const slice = textBeforeQuote.slice(startIdx);
    const shapeMatch =
      /^(\*{1,2})([^:*\n]+?)\s*:\s*\1\s*$/.exec(slice) ||
      /^(\*{1,2})([^:*\n]+?)\1\s*:\s*$/.exec(slice) ||
      /^()([^:*\n]+?)\s*:\s*$/.exec(slice);
    if (!shapeMatch) continue;

    const candidate = isValidSpeakerName(shapeMatch[2]);
    if (candidate) {
      return {
        before: textBeforeQuote.slice(0, startIdx),
        speakerRaw: slice,
        speakerName: candidate,
      };
    }
  }

  return null;
}

function resolveSpeakerName(
  speakerName: string | null,
  mainCharacterName?: string
): string | null {
  if (!speakerName) return null;
  if (!mainCharacterName) return speakerName;

  const normMain = mainCharacterName
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+-\s+.*$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!normMain) return speakerName;

  const normSpeaker = speakerName.replace(/\s+/g, " ").trim().toLowerCase();
  if (normSpeaker === normMain) return null;

  const mainTokens = normMain.split(" ").filter(Boolean);
  const significantMainTokens = mainTokens
    .map((tok) => tok.replace(/\.$/, ""))
    .filter((tok) => tok.length >= 2 && !HONORIFIC_WORDS.has(tok));
  const firstMainWord = significantMainTokens[0] ?? "";
  const lastMainWord =
    significantMainTokens[significantMainTokens.length - 1] ?? "";

  if (
    !normSpeaker.includes(" ") &&
    normSpeaker.length >= 2 &&
    (normSpeaker === firstMainWord || normSpeaker === lastMainWord)
  ) {
    return null;
  }

  return speakerName;
}

function extractLeadingNarratorPrefix(part: string): string | null {
  if (!part.includes(":")) return null;
  const leadMatch = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
  const core = leadMatch?.[2] ?? "";
  if (!core) return null;

  // Wrapped form: "*Narrator: The room goes quiet.*"
  const wrapped = /^\*+\s*(?:narrator|scene)\s*:\s*([\s\S]+?)\s*\*+$/i.exec(core);
  if (wrapped && wrapped[1].replace(/\*+/g, "").trim()) {
    return wrapped[1].replace(/\*+/g, "").trim();
  }

  // Raw form: "Narrator: *The room goes quiet.*" or "**Narrator:** *...*" or "Narrator: The room goes quiet."
  const raw =
    /^(?:\*{1,2})?(?:narrator|scene)(?:\*{1,2})?\s*:\s*(?:\*{1,2})?\s*([\s\S]+)$/i.exec(
      core
    );
  if (raw) {
    const cleaned = raw[1].replace(/\*+/g, "").trim();
    if (cleaned) return cleaned;
  }
  return null;
}

function inferSpeakerFromActionText(
  actionText: string,
  knownSpeakers: string[] | undefined,
  mainCharacterName?: string
): string | null {
  if (!knownSpeakers || knownSpeakers.length === 0 || !actionText.trim()) {
    return null;
  }

  const trimmedAction = actionText.trim();

  const extractNameTokens = (name: string): string[] => {
    const clean = name
      .replace(/\s*\([^)]*\)\s*$/g, "")
      .replace(/\s+-\s+.*$/g, "")
      .trim();
    const parts = clean
      .split(/\s+/)
      .map((p) => p.replace(/\.$/, ""))
      .filter((p) => p.length >= 2 && !HONORIFIC_WORDS.has(p.toLowerCase()));
    if (parts.length === 0) return [];
    const first = parts[0];
    const last = parts[parts.length - 1];
    return first.toLowerCase() === last.toLowerCase() ? [first] : [first, last];
  };

  // Only infer a speaker when the character name is literally the grammatical
  // subject at the start of the action beat (never possessive "Sakura's" and
  // never mid-sentence like "snatches the glove out of Sakura's hands").
  const startsWithName = (name: string): boolean => {
    for (const token of extractNameTokens(name)) {
      const esc = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const subjectRe = new RegExp(
        `^${esc}(?!['’]s(?:\\b|$))(?=$|[^\\p{L}\\p{N}])`,
        "iu"
      );
      if (subjectRe.test(trimmedAction)) return true;
    }
    return false;
  };

  if (mainCharacterName && startsWithName(mainCharacterName)) {
    return null;
  }

  for (const npc of knownSpeakers) {
    const resolved = resolveSpeakerName(npc, mainCharacterName);
    if (!resolved) continue;
    if (startsWithName(resolved)) {
      return resolved;
    }
  }

  return null;
}

function extractLeadingSpeakerBeforeAction(part: string): {
  speakerName: string;
  speakerRaw: string;
  rest: string;
} | null {
  if (!part.includes(":")) return null;
  const leadMatch = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
  const leadWs = leadMatch?.[1] ?? "";
  const core = leadMatch?.[2] ?? "";
  const trailWs = leadMatch?.[3] ?? "";
  if (!core) return null;

  // Already-normalized legacy form: "*Sakura: She stands...*"
  const wrappedAction = /^\*([^:*\n]+?)\s*:\s+([\s\S]+)\*$/.exec(core);
  if (wrappedAction) {
    const candidate = isValidSpeakerName(wrappedAction[1]);
    const restCore = wrappedAction[2].trim();
    if (candidate && restCore) {
      return {
        speakerName: candidate,
        speakerRaw: `${leadWs}${candidate}: `,
        rest: `*${restCore}*${trailWs}`,
      };
    }
  }

  // Raw form: "Sakura: *She stands...*" or "**Sakura:** *She stands...*"
  const rawMatch =
    /^(\*{1,2})([^:*\n]+?)\s*:\s*\1(\s+)([\s\S]+)$/.exec(core) ||
    /^(\*{1,2})([^:*\n]+?)\1\s*:(\s+)([\s\S]+)$/.exec(core) ||
    /^()([^:*\n]+?)\s*:(\s+)([\s\S]+)$/.exec(core);
  if (!rawMatch) return null;

  const candidate = isValidSpeakerName(rawMatch[2]);
  const restCore = rawMatch[4];
  if (!candidate || !restCore.replace(/\*+/g, "").trim()) return null;

  const prefixLen = core.length - restCore.length;
  return {
    speakerName: candidate,
    speakerRaw: `${leadWs}${core.slice(0, prefixLen)}`,
    rest: `${restCore}${trailWs}`,
  };
}

function wrapActionWithAsterisks(part: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
  const lead = match?.[1] ?? "";
  const core = match?.[2] ?? "";
  const trail = match?.[3] ?? "";
  const cleaned = core.replace(/\*+/g, "").trim();

  if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) {
    return part.replace(/\*+/g, "");
  }

  return `${lead}*${cleaned}*${trail}`;
}

/**
 * Ensures every non-dialogue narration/action segment on a line is wrapped in
 * `*asterisks*` while leaving quoted dialogue and NPC speaker prefixes untouched.
 */
export function normalizeRoleplayAsterisks(
  text: string,
  _opts?: { isStreaming?: boolean }
): string {
  if (!text) return text;

  const lines = text.split("\n");
  return lines
    .map((line, idx) => {
      if (!line.trim()) return line;

      let target = line;
      let tail = "";

      if (idx === lines.length - 1) {
        const lastStraightIdx = line.lastIndexOf('"');
        const hasUnclosedStraight =
          (line.match(/"/g) ?? []).length % 2 === 1 &&
          lastStraightIdx >= 0 &&
          isOpeningQuoteAt(line, lastStraightIdx);
        const lastOpenCurly = line.lastIndexOf("“");
        const lastCloseCurly = line.lastIndexOf("”");
        const hasUnclosedCurly = lastOpenCurly > lastCloseCurly;

        if (hasUnclosedStraight || hasUnclosedCurly) {
          const splitIdx = Math.max(
            hasUnclosedStraight ? lastStraightIdx : -1,
            hasUnclosedCurly ? lastOpenCurly : -1
          );
          if (splitIdx >= 0) {
            target = line.slice(0, splitIdx);
            tail = line.slice(splitIdx);
          }
        }
      }

      const parts = target.split(/("[^"\n]+"|“[^”\n]+”)/g);
      const normalized = parts
        .map((part, partIdx) => {
          if (partIdx % 2 === 1) return part;

          const hasFollowingDialogue =
            partIdx < parts.length - 1 ||
            tail.length > 0 ||
            (Boolean(_opts?.isStreaming) &&
              idx === lines.length - 1 &&
              partIdx === parts.length - 1);

          if (hasFollowingDialogue) {
            const prefix = extractTrailingSpeakerPrefix(part);
            if (prefix) {
              return `${wrapActionWithAsterisks(prefix.before)}${prefix.speakerRaw}`;
            }
          }

          if (partIdx === 0) {
            const narratorText = extractLeadingNarratorPrefix(part);
            if (narratorText) {
              return `Narrator: *${narratorText}*`;
            }
            const leading = extractLeadingSpeakerBeforeAction(part);
            if (leading) {
              return `${leading.speakerRaw}${wrapActionWithAsterisks(leading.rest)}`;
            }
          }

          return wrapActionWithAsterisks(part);
        })
        .join("");

      return `${normalized}${tail}`;
    })
    .join("\n");
}

export interface NpcProfile {
  name: string;
  role: string;
  personality: string;
  appearance: string;
  relationship?: string;
  knows?: string[];
  unknown?: string[];
  pinned?: string[];
}

export interface LiveMindState {
  scene: string;
  mood: string;
  nextBeat: string;
  established: string[];
  charKnows: string[];
  unknownToChar: string[];
  openThreads: string[];
  characters: NpcProfile[];
  updatedAt?: number;
}

export const EMPTY_LIVE_MIND_STATE: LiveMindState = {
  scene: "",
  mood: "",
  nextBeat: "",
  established: [],
  charKnows: [],
  unknownToChar: [],
  openThreads: [],
  characters: [],
};

function trimCleanly(raw: string, maxLen: number): string {
  const clean = raw.replace(/\r?\n/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastPunct = Math.max(
    slice.lastIndexOf("."),
    slice.lastIndexOf("!"),
    slice.lastIndexOf("?")
  );
  if (lastPunct >= Math.floor(maxLen * 0.6)) {
    return slice.slice(0, lastPunct + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(" ");
  const boundary = lastSpace > 0 ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return `${boundary}…`;
}

function sanitizeLiveList(raw: unknown, maxItems: number, maxLen = 260): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = trimCleanly(item, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeNpcProfiles(raw: unknown, maxItems = 6): NpcProfile[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: NpcProfile[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawName = typeof obj.name === "string" ? trimCleanly(obj.name, 36) : "";
    if (!rawName || rawName.length < 2) continue;
    if (!isValidSpeakerName(rawName)) continue;
    const key = rawName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const relationship =
      typeof obj.relationship === "string"
        ? trimCleanly(obj.relationship, 120)
        : "";
    const knows = sanitizeLiveList(obj.knows, 50, 160);
    const unknown = sanitizeLiveList(obj.unknown, 50, 160);
    const pinned = sanitizeLiveList(obj.pinned, 50, 160);

    out.push({
      name: rawName,
      role: typeof obj.role === "string" ? trimCleanly(obj.role, 60) : "",
      personality:
        typeof obj.personality === "string" ? trimCleanly(obj.personality, 140) : "",
      appearance:
        typeof obj.appearance === "string" ? trimCleanly(obj.appearance, 100) : "",
      ...(relationship ? { relationship } : {}),
      ...(knows.length > 0 ? { knows } : {}),
      ...(unknown.length > 0 ? { unknown } : {}),
      ...(pinned.length > 0 ? { pinned } : {}),
    });
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeLiveMindState(raw: unknown): LiveMindState {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_LIVE_MIND_STATE, charKnows: [], characters: [] };
  }
  const obj = raw as Record<string, unknown>;
  const charKnows = sanitizeLiveList(obj.charKnows, 50, 220);
  const unknownToChar = sanitizeLiveList(obj.unknownToChar, 50, 260);
  const characters = normalizeNpcProfiles(obj.characters, 6);
  const updatedAt =
    typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : undefined;

  return {
    scene: "",
    mood: "",
    nextBeat: "",
    established: [],
    charKnows,
    unknownToChar,
    openThreads: [],
    characters,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

export function parseLiveMindState(
  raw: string | LiveMindState | null | undefined
): LiveMindState {
  if (!raw) return { ...EMPTY_LIVE_MIND_STATE, charKnows: [], characters: [] };
  if (typeof raw !== "string") return normalizeLiveMindState(raw);
  const trimmed = raw.trim();
  if (!trimmed) return { ...EMPTY_LIVE_MIND_STATE, charKnows: [], characters: [] };
  try {
    return normalizeLiveMindState(JSON.parse(trimmed));
  } catch {
    return { ...EMPTY_LIVE_MIND_STATE, charKnows: [], characters: [] };
  }
}

export function hasLiveMindContent(state: LiveMindState): boolean {
  return (
    state.charKnows.length > 0 ||
    state.unknownToChar.length > 0 ||
    state.characters.length > 0
  );
}

export function serializeLiveMindState(state: LiveMindState): string {
  const normalized = normalizeLiveMindState(state);
  if (!hasLiveMindContent(normalized)) return "";
  let json = JSON.stringify(normalized);
  if (json.length <= 3900) return json;

  const trimmed: LiveMindState = {
    ...normalized,
    established: [...normalized.established],
    charKnows: [...normalized.charKnows],
    unknownToChar: [...normalized.unknownToChar],
    openThreads: [...normalized.openThreads],
    characters: normalized.characters.map((c) => ({
      ...c,
      ...(c.knows ? { knows: [...c.knows] } : {}),
      ...(c.unknown ? { unknown: [...c.unknown] } : {}),
      ...(c.pinned ? { pinned: [...c.pinned] } : {}),
    })),
  };
  const dropOneNpcMemory = (): boolean => {
    for (let i = trimmed.characters.length - 1; i >= 0; i--) {
      const npc = trimmed.characters[i];
      if (npc.pinned && npc.pinned.length > 0) {
        npc.pinned.pop();
        if (npc.pinned.length === 0) delete npc.pinned;
        return true;
      }
      if (npc.unknown && npc.unknown.length > 0) {
        npc.unknown.pop();
        if (npc.unknown.length === 0) delete npc.unknown;
        return true;
      }
      if (npc.knows && npc.knows.length > 0) {
        npc.knows.pop();
        if (npc.knows.length === 0) delete npc.knows;
        return true;
      }
    }
    return false;
  };
  while (json.length > 3900) {
    if (trimmed.openThreads.length > 1) {
      trimmed.openThreads.pop();
    } else if (trimmed.established.length > 1) {
      trimmed.established.pop();
    } else if (dropOneNpcMemory()) {
      // Dropped one per-character memory item cleanly
    } else if (trimmed.charKnows.length > 1) {
      trimmed.charKnows.pop();
    } else if (trimmed.unknownToChar.length > 1) {
      trimmed.unknownToChar.pop();
    } else if (trimmed.characters.length > 1) {
      trimmed.characters.pop();
    } else if (trimmed.charKnows.length > 0) {
      trimmed.charKnows.pop();
    } else if (trimmed.unknownToChar.length > 0) {
      trimmed.unknownToChar.pop();
    } else if (trimmed.characters.length > 0) {
      trimmed.characters.pop();
    } else {
      break;
    }
    json = JSON.stringify(trimmed);
  }
  return json.length <= 3900 ? json : JSON.stringify(EMPTY_LIVE_MIND_STATE);
}

export function formatLiveMindForPrompt(
  state: LiveMindState,
  charName: string,
  userName: string
): string {
  const sub = (txt: string) => substitutePlaceholders(txt, charName, userName);
  const sections: string[] = [];

  if (state.characters.length > 0) {
    const firstNpc = state.characters[0]?.name || "Sakura";
    let hasPerNpcKnowledge = false;
    const npcLines: string[] = [
      `### Side Characters (keep every voice, relationship, and knowledge boundary strictly separate)`,
    ];
    for (const npc of state.characters) {
      const roleTag = npc.role ? ` (${sub(npc.role)})` : "";
      const traits: string[] = [];
      if (npc.personality) traits.push(sub(npc.personality));
      if (npc.appearance) traits.push(`Look: ${sub(npc.appearance)}`);
      npcLines.push(
        `- ${npc.name}${roleTag}${traits.length ? `: ${traits.join(" · ")}` : ""}`
      );
      if (npc.relationship) {
        npcLines.push(`  Relationship: ${sub(npc.relationship)}`);
      }
      if (npc.knows && npc.knows.length > 0) {
        hasPerNpcKnowledge = true;
        npcLines.push(
          `  Knows privately: ${npc.knows.map((k) => sub(k)).join("; ")}`
        );
      }
      if (npc.unknown && npc.unknown.length > 0) {
        hasPerNpcKnowledge = true;
        npcLines.push(
          `  Does NOT know yet: ${npc.unknown.map((u) => sub(u)).join("; ")}`
        );
      }
      if (npc.pinned && npc.pinned.length > 0) {
        hasPerNpcKnowledge = true;
        npcLines.push(
          `  Pinned for ${npc.name}: ${npc.pinned.map((p) => sub(p)).join("; ")}`
        );
      }
    }
    if (hasPerNpcKnowledge) {
      npcLines.push(
        `Knowledge boundary rule: Each character only acts on their own "Knows privately" / "Pinned" facts and events they witnessed directly. Never leak one character's private knowledge to another or let someone guess what is under their "Does NOT know yet".`
      );
    }
    npcLines.push(
      `Use Name: on every speaking character line (including ${charName}) and Narrator: *...* for scene-wide beats (e.g. ${charName}: *...* "..." / ${firstNpc}: *...* "..." / Narrator: *...*). Let them clash, interrupt, and stay true to their own attitude.`
    );
    sections.push(npcLines.join("\n"));
  }

  if (state.charKnows.length > 0) {
    const lines: string[] = [
      `### ${charName}'s Private Knowledge (ONLY ${charName} knows these; do not leak to side characters unless told in-scene)`,
    ];
    state.charKnows.forEach((item) => lines.push(`- ${sub(item)}`));
    sections.push(lines.join("\n"));
  }

  if (state.unknownToChar.length > 0) {
    const lines: string[] = [
      `### Unknown to ${charName} (currently unknown; treat naturally without guessing or pressing ${userName})`,
    ];
    state.unknownToChar.forEach((item) => lines.push(`- ${sub(item)}`));
    sections.push(lines.join("\n"));
  }

  return sections.join("\n\n");
}

export interface BuildPromptInput {
  writingStyle: WritingStyle;
  styleOverride: StyleOverride;
  customSystemPrompt: string;
  character: {
    cardType: "CHARACTER" | "SCENARIO";
    name: string;
    tagline?: string;
    personality?: string;
    backstory?: string;
    appearance?: string;
    scenario?: string;
    exampleDialogues?: string;
    customRules?: string;
  };
  persona: {
    name: string;
    description?: string;
  } | null;
  memorySummary: string;
  pinnedMemories?: string[];
  liveState?: LiveMindState | string | null;
  authorsNote: string;
  messages: Array<{
    role: "USER" | "ASSISTANT";
    content: string;
  }>;
  samplers: SamplerSettings;
  replyLength?: ReplyLengthMode;
  continueMode?: boolean;
  inspireDirective?: {
    targetRole: "USER" | "ASSISTANT";
    direction: string;
  };
}

export function buildPromptMessages(input: BuildPromptInput): {
  messages: OpenAIChatMessage[];
  breakdown: ContextBreakdown;
} {
  const charName = input.character.name || "Character";
  const userName = input.persona?.name || "User";
  const sub = (txt: string) => substitutePlaceholders(txt, charName, userName);

  const effectiveStyle: WritingStyle =
    input.styleOverride === "INHERIT" ? input.writingStyle : input.styleOverride;

  const stylePrompt =
    effectiveStyle === "CUSTOM"
      ? input.customSystemPrompt.trim() || WRITING_STYLE_PROMPTS.GROUNDED_MODERN
      : WRITING_STYLE_PROMPTS[effectiveStyle];

  const cardSections: string[] = [];
  if (input.character.cardType === "SCENARIO") {
    cardSections.push(`### Scenario: ${charName}`);
  } else {
    cardSections.push(`### Character: ${charName}`);
  }
  if (input.character.tagline?.trim()) {
    cardSections.push(`Tagline: ${sub(input.character.tagline.trim())}`);
  }
  if (input.character.personality?.trim()) {
    cardSections.push(`Personality:\n${sub(input.character.personality.trim())}`);
  }
  if (input.character.appearance?.trim()) {
    cardSections.push(`Appearance:\n${sub(input.character.appearance.trim())}`);
  }
  if (input.character.backstory?.trim()) {
    cardSections.push(`Backstory:\n${sub(input.character.backstory.trim())}`);
  }
  if (input.character.scenario?.trim()) {
    cardSections.push(`Scenario:\n${sub(input.character.scenario.trim())}`);
  }
  if (input.character.customRules?.trim()) {
    cardSections.push(`Rules:\n${sub(input.character.customRules.trim())}`);
  }
  if (input.character.exampleDialogues?.trim()) {
    cardSections.push(`Example Dialogues:\n${sub(input.character.exampleDialogues.trim())}`);
  }

  const cardBlock = cardSections.join("\n\n");
  const personaBlock = input.persona?.name?.trim()
    ? `### User Persona: ${userName}${
        input.persona.description?.trim()
          ? `\n${sub(input.persona.description.trim())}`
          : ""
      }`
    : "";

  const baseSystemText = [sub(stylePrompt), cardBlock, personaBlock]
    .filter(Boolean)
    .join("\n\n---\n\n");
  const systemTokens = estimateTokens(baseSystemText);

  const pinnedLines = (input.pinnedMemories ?? [])
    .map((m) => m.trim())
    .filter((m) => m.length > 0);
  const pinnedBlock =
    pinnedLines.length > 0
      ? `### Pinned Memories (Permanent Facts: ALWAYS honor, never contradict)\n${pinnedLines
          .map((m) => `- ${sub(m)}`)
          .join("\n")}`
      : "";

  const parsedLiveState = parseLiveMindState(input.liveState);
  const liveStateBlock = formatLiveMindForPrompt(parsedLiveState, charName, userName);

  const summaryBlock = input.memorySummary.trim()
    ? `### Long-Term Memory Summary\n${sub(input.memorySummary.trim())}`
    : "";

  const memoryBlock = [pinnedBlock, liveStateBlock, summaryBlock]
    .filter(Boolean)
    .join("\n\n");
  const memoryTokens = memoryBlock ? estimateTokens(memoryBlock) : 0;

  const noteBlock = input.authorsNote.trim()
    ? `### Author's Note\n${sub(input.authorsNote.trim())}`
    : "";
  const authorsNoteTokens = noteBlock ? estimateTokens(noteBlock) : 0;

  const formattedHistory: OpenAIChatMessage[] = input.messages
    .filter((m) => m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === "USER" ? "user" : "assistant",
      content: sub(m.content),
    }));

  const lastAssistantRaw = [...formattedHistory]
    .reverse()
    .find((m) => m.role === "assistant");

  const hasSideCharacters = parsedLiveState.characters.length > 0;
  const replyLength: ReplyLengthMode = input.replyLength ?? "medium";
  const replyLengthInstruction = hasSideCharacters
    ? replyLength === "short"
      ? `Write at most 2-3 short lines total (1 sentence each, ~35 words max total). No extra narration.`
      : replyLength === "medium"
      ? `Write at most 3-4 short lines total (1 sentence per line, ~55 words max total). Keep each line punchy; no extra filler beats.`
      : `Write 4-6 short lines total (1-2 sentences per line, ~95 words max total), letting contrasting characters react naturally.`
    : replyLength === "short"
    ? `Write a tight, grounded beat: 1-3 sentences total. Stay in the moment and match the scene's tone directly.`
    : replyLength === "medium"
    ? `Write a sharp, natural reply: 2-4 sentences total. Keep it brief on short turns instead of padding into a monologue.`
    : `Write an immersive, vivid reply: 5-8 sentences total. Let the moment breathe with concrete detail and honest emotional weight, staying right in the scene or progressing only when it fits.`;

  const currentTurnBlock = hasSideCharacters
    ? `### Current Turn\n${replyLengthInstruction}\n\nPlay the room strictly in character using the Name: format (including ${charName}) and Narrator: *...* for scene-wide beats. Write only the story.`
    : `### Current Turn\n${replyLengthInstruction}\n\nWrite only ${charName}'s next in-character beat (or ${userName}'s message when rewriting for ${userName}). Stay strictly inside the story.`;

  let oneOffUserDirective = "";
  if (input.continueMode) {
    const tailSnippet = lastAssistantRaw
      ? lastAssistantRaw.content.trim().slice(-80).replace(/\s+/g, " ")
      : "";
    oneOffUserDirective = tailSnippet
      ? `Continue the scene seamlessly right after: "...${tailSnippet}". Write 2-3 brand-new vivid sentences that advance the scene into a fresh action, line, or turn without repeating anything already written above.`
      : `Continue the scene from right where you left off. Write 2-3 brand-new vivid sentences that advance the scene into a fresh action or turn without repeating words already written. Keep the exact same voice and *action* / "dialogue" formatting.`;
  } else if (input.inspireDirective?.direction.trim()) {
    const dir = sub(input.inspireDirective.direction.trim());
    if (input.inspireDirective.targetRole === "ASSISTANT") {
      oneOffUserDirective = `[Rewrite direction for ${charName}: write ${charName}'s response at this exact point in the conversation following this direction: "${dir}". Stay faithful to ${charName}'s voice, the scene, memories, and *action* / "dialogue" formatting.]`;
    } else {
      oneOffUserDirective = `[Rewrite direction for ${userName}: write ONLY ${userName}'s message at this exact point in the conversation following this direction: "${dir}". Write strictly from ${userName}'s perspective and never speak or act as ${charName}.]`;
    }
  }

  const currentTurnTokens =
    estimateTokens(currentTurnBlock) +
    (oneOffUserDirective ? estimateTokens(oneOffUserDirective) : 0);

  const reserveTokens = Math.max(256, input.samplers.maxTokens + 256);
  const availableForHistory = Math.max(
    512,
    input.samplers.contextLimit -
      reserveTokens -
      systemTokens -
      memoryTokens -
      authorsNoteTokens -
      currentTurnTokens
  );

  const keptReversed: OpenAIChatMessage[] = [];
  let historyTokens = 0;

  for (let i = formattedHistory.length - 1; i >= 0; i--) {
    const msg = formattedHistory[i];
    const msgTokens = estimateTokens(msg.content);
    if (keptReversed.length > 0 && historyTokens + msgTokens > availableForHistory) {
      break;
    }
    keptReversed.push(msg);
    historyTokens += msgTokens;
  }

  const keptHistory = keptReversed.reverse();
  const droppedCount = formattedHistory.length - keptHistory.length;

  const singleSystemText = [
    sub(stylePrompt),
    cardBlock,
    personaBlock,
    summaryBlock,
    currentTurnBlock,
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const dynamicParts = [pinnedBlock, liveStateBlock, noteBlock].filter(Boolean);
  const dynamicContextTag =
    dynamicParts.length > 0
      ? `<context_note>\n${dynamicParts.join("\n\n")}\n</context_note>`
      : "";

  const payload: OpenAIChatMessage[] = [
    { role: "system", content: singleSystemText },
    ...keptHistory,
  ];

  const tailAdditions = [dynamicContextTag, oneOffUserDirective]
    .filter(Boolean)
    .join("\n\n");

  if (tailAdditions) {
    const lastPayloadMsg = payload[payload.length - 1];
    if (lastPayloadMsg && lastPayloadMsg.role === "user") {
      payload[payload.length - 1] = {
        role: "user",
        content: `${lastPayloadMsg.content}\n\n${tailAdditions}`,
      };
    } else {
      payload.push({
        role: "user",
        content: [oneOffUserDirective, dynamicContextTag]
          .filter(Boolean)
          .join("\n\n"),
      });
    }
  }

  return {
    messages: payload,
    breakdown: {
      systemTokens,
      memoryTokens,
      authorsNoteTokens,
      historyTokens,
      totalTokens: systemTokens + memoryTokens + authorsNoteTokens + historyTokens,
      contextLimit: input.samplers.contextLimit,
      reserveTokens,
      droppedCount,
    },
  };
}

const META_DIRECTIVE_BLOCK_RE =
  /^\s*\[[A-Z][A-Z0-9 &/'\-]{2,40}:\s*[^\]\n]{8,800}\]\s*(?:\n+|$)/;

/**
 * Strips leaked bracketed meta-directive notes (e.g. `[SCENE CONTINUITY: ...]`)
 * emitted by the model without touching ordinary roleplay text or dialogue.
 */
export function stripMetaDirectives(text: string): string {
  if (!text) return text;
  let result = text;
  for (let i = 0; i < 6; i++) {
    const next = result.replace(META_DIRECTIVE_BLOCK_RE, "");
    if (next === result) break;
    result = next;
  }
  return result.trimStart();
}

export function findCleanStopCutoff(text: string, maxSentences: number): string | null {
  if (!text || maxSentences <= 0) return null;

  let inStraightQuote = false;
  let inCurlyQuote = false;
  let inAsterisk = false;
  let hasSpokenQuote = false;
  let sentenceCount = 0;

  const consumeClosingDelimiters = (startIdx: number): number => {
    let idx = startIdx;
    while (idx < text.length) {
      const c = text[idx];
      if (c === '"') {
        inStraightQuote = !inStraightQuote;
        idx += 1;
      } else if (c === "”") {
        inCurlyQuote = false;
        idx += 1;
      } else if (c === "*") {
        inAsterisk = !inAsterisk;
        idx += 1;
      } else if (c === ")" || c === "]") {
        idx += 1;
      } else {
        break;
      }
    }
    return idx;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (ch === '"') {
      inStraightQuote = !inStraightQuote;
      hasSpokenQuote = true;
      continue;
    }
    if (ch === "“") {
      inCurlyQuote = true;
      hasSpokenQuote = true;
      continue;
    }
    if (ch === "”") {
      inCurlyQuote = false;
      continue;
    }
    if (ch === "*") {
      inAsterisk = !inAsterisk;
      continue;
    }

    if (
      ch === "\n" &&
      text[i + 1] === "\n" &&
      !inStraightQuote &&
      !inCurlyQuote &&
      !inAsterisk
    ) {
      const words = text.slice(0, i).trim().split(/\s+/).filter(Boolean).length;
      if (
        sentenceCount >= Math.max(3, maxSentences - 1) &&
        ((hasSpokenQuote && words >= 32) || words >= 45)
      ) {
        return text.slice(0, i).trimEnd();
      }
      continue;
    }

    if (ch === "." || ch === "!" || ch === "?") {
      if (ch === "." && text[i + 1] === ".") {
        continue;
      }

      const isEllipsis = ch === "." && text[i - 1] === ".";
      if (
        ch === "." &&
        !isEllipsis &&
        /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e)\.$/i.test(
          text.slice(Math.max(0, i - 8), i + 1)
        )
      ) {
        continue;
      }

      const afterClosing = consumeClosingDelimiters(i + 1);
      const nextChar = text[afterClosing];
      if (!nextChar || !/\s/.test(nextChar)) {
        i = afterClosing - 1;
        continue;
      }

      if (isEllipsis) {
        const restMatch = /^\s*([a-z])/.exec(text.slice(afterClosing));
        if (restMatch) {
          i = afterClosing - 1;
          continue;
        }
      }

      sentenceCount += 1;
      if (
        sentenceCount >= maxSentences &&
        !inStraightQuote &&
        !inCurlyQuote &&
        !inAsterisk
      ) {
        return text.slice(0, afterClosing).trimEnd();
      }

      i = afterClosing - 1;
    }
  }

  return null;
}

export interface ChatBubbleSegment {
  kind: "dialogue" | "action";
  text: string;
  speaker?: string | null;
  isSceneNarrator?: boolean;
}

/**
 * Strips any repeated prefix/sentence overlap when the LLM echoes the end of
 * the previous message during a "Continue" generation.
 */
export function dedupeContinuation(existingText: string, continuation: string): string {
  let cont = continuation.trim();
  if (!cont) return "";

  const prev = existingText.trim();
  if (!prev) return cont;

  const prevLower = prev.toLowerCase();
  const contLower = cont.toLowerCase();

  if (contLower.startsWith(prevLower)) {
    return cont.slice(prev.length).trim();
  }

  const maxOverlap = Math.min(prev.length, cont.length);
  for (let len = maxOverlap; len >= 12; len--) {
    if (prevLower.slice(-len) === contLower.slice(0, len)) {
      return cont.slice(len).trim();
    }
  }

  const firstSentenceMatch = /^(.+?[.!?])(?:\s+|$)/.exec(cont);
  if (firstSentenceMatch && firstSentenceMatch[1].length >= 16) {
    const firstSentence = firstSentenceMatch[1].trim();
    if (prevLower.slice(-260).includes(firstSentence.toLowerCase())) {
      cont = cont.slice(firstSentenceMatch[0].length).trim();
    }
  }

  return cont;
}

function extractLeadingSpeakerFromDialogue(spoken: string): {
  speakerName: string;
  cleanedText: string;
} | null {
  const trimmed = spoken.trim();
  if (!trimmed || !trimmed.includes(":")) return null;

  const match =
    /^(\*{1,2})([^:*\n]+?)\s*:\s*\1\s+([\s\S]+)$/.exec(trimmed) ||
    /^(\*{1,2})([^:*\n]+?)\1\s*:\s+([\s\S]+)$/.exec(trimmed) ||
    /^()([^:*\n]+?)\s*:\s+([\s\S]+)$/.exec(trimmed);
  if (!match) return null;

  const candidate = isValidSpeakerName(match[2]);
  const cleanedText = match[3].trim();
  if (!candidate || !cleanedText) return null;

  return { speakerName: candidate, cleanedText };
}

function isIncompleteLeadingSpeakerInDialogue(spoken: string): boolean {
  const trimmed = spoken.trim();
  if (!trimmed || !trimmed.includes(":")) return false;

  const match =
    /^(\*{1,2})([^:*\n]+?)\s*:\s*\1\s*$/.exec(trimmed) ||
    /^(\*{1,2})([^:*\n]+?)\1\s*:\s*$/.exec(trimmed) ||
    /^()([^:*\n]+?)\s*:\s*$/.exec(trimmed);
  if (!match) return false;

  return isValidSpeakerName(match[2]) !== null;
}

/**
 * Splits an RP message into ordered chat bubbles so spoken `"dialogue"` renders
 * as distinct message bubbles separate from `*action/narration*` beats.
 */
export function splitIntoChatSegments(
  text: string,
  isUser: boolean,
  opts?: {
    isStreaming?: boolean;
    mainCharacterName?: string;
    knownSpeakers?: string[];
  }
): ChatBubbleSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (isUser) {
    const userSegments: ChatBubbleSegment[] = [];
    for (const line of trimmed.split(/\n+/)) {
      const cleanLine = line.trim();
      if (!cleanLine) continue;

      let plainBuf = "";
      const flushPlain = () => {
        const text = plainBuf.trim();
        plainBuf = "";
        if (text) {
          userSegments.push({ kind: "dialogue", text });
        }
      };

      let i = 0;
      while (i < cleanLine.length) {
        const ch = cleanLine[i];
        if (ch === "*") {
          const closeIdx = cleanLine.indexOf("*", i + 1);
          if (closeIdx !== -1) {
            flushPlain();
            const actionText = cleanLine.slice(i + 1, closeIdx).trim();
            if (actionText) {
              userSegments.push({ kind: "action", text: actionText });
            }
            i = closeIdx + 1;
            continue;
          }
        } else if (
          (ch === '"' || ch === "“") &&
          isOpeningQuoteAt(cleanLine, i)
        ) {
          const closeChar = ch === "“" ? "”" : '"';
          const closeIdx = cleanLine.indexOf(closeChar, i + 1);
          if (closeIdx !== -1) {
            flushPlain();
            const spoken = cleanLine.slice(i + 1, closeIdx).trim();
            if (spoken) {
              userSegments.push({ kind: "dialogue", text: spoken });
            }
            i = closeIdx + 1;
            continue;
          }
        }

        plainBuf += ch;
        i += 1;
      }

      flushPlain();
    }
    return userSegments.length > 0
      ? userSegments
      : [{ kind: "dialogue", text: trimmed }];
  }

  const segments: ChatBubbleSegment[] = [];
  let lastActionText = "";
  let lastActionWasNarrator = false;
  const pushNarration = (raw: string, isSceneNarrator = false) => {
    const cleaned = raw.replace(/\*+/g, "").trim();
    if (cleaned && /[\p{L}\p{N}]/u.test(cleaned)) {
      if (isSceneNarrator) {
        segments.push({ kind: "action", text: cleaned, isSceneNarrator: true });
      } else {
        segments.push({ kind: "action", text: cleaned });
      }
      lastActionText = cleaned;
      lastActionWasNarrator = isSceneNarrator;
    }
  };

  const lines = trimmed.split(/\n+/);
  let carriedSpeaker: string | null = null;
  let carriedSpeakerExplicit = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const cleanLine = lines[lineIdx].trim();
    if (!cleanLine) continue;

    // Handle streaming incomplete "Narrator:" or "Scene:" line cleanly
    if (
      opts?.isStreaming &&
      lineIdx === lines.length - 1 &&
      /^(?:\*{1,2})?(?:narrator|scene)(?:\*{1,2})?\s*:\s*\*?\s*$/i.test(cleanLine)
    ) {
      continue;
    }

    let pendingSpeaker: string | null = carriedSpeaker;
    let pendingSpeakerExplicit = carriedSpeakerExplicit;
    carriedSpeaker = null;
    carriedSpeakerExplicit = false;
    const parts = cleanLine.split(/("[^"\n]*"|“[^”\n]*”)/g);

    // Check explicit standalone "Narrator: ..." line (with no inline quotes)
    if (parts.length === 1) {
      const narratorOnly = extractLeadingNarratorPrefix(cleanLine);
      if (narratorOnly) {
        pushNarration(narratorOnly, true);
        continue;
      }
    }

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part) continue;

      if (i % 2 === 1) {
        let spoken = part.slice(1, -1).trim();
        let speaker = pendingSpeaker;
        const wasExplicit = pendingSpeakerExplicit;
        pendingSpeaker = null;
        pendingSpeakerExplicit = false;
        if (spoken && speaker === null && !wasExplicit) {
          const inside = extractLeadingSpeakerFromDialogue(spoken);
          if (inside) {
            speaker = resolveSpeakerName(
              inside.speakerName,
              opts?.mainCharacterName
            );
            spoken = inside.cleanedText;
          } else if (
            !lastActionWasNarrator &&
            opts?.knownSpeakers &&
            opts.knownSpeakers.length > 0 &&
            lastActionText
          ) {
            speaker = inferSpeakerFromActionText(
              lastActionText,
              opts.knownSpeakers,
              opts.mainCharacterName
            );
          }
        }
        if (spoken) {
          segments.push({ kind: "dialogue", text: spoken, speaker });
          lastActionText = "";
          lastActionWasNarrator = false;
        }
      } else {
        const openQuoteIdx = findUnclosedOpeningQuoteIndex(part);
        if (openQuoteIdx !== -1) {
          const beforeQuote = part.slice(0, openQuoteIdx);
          const prefix = extractTrailingSpeakerPrefix(beforeQuote);
          let speaker: string | null = pendingSpeaker;
          let wasExplicit = pendingSpeakerExplicit;
          pendingSpeaker = null;
          pendingSpeakerExplicit = false;
          if (prefix) {
            speaker = resolveSpeakerName(
              prefix.speakerName,
              opts?.mainCharacterName
            );
            wasExplicit = true;
            pushNarration(prefix.before);
          } else {
            const narratorBefore =
              i === 0 ? extractLeadingNarratorPrefix(beforeQuote) : null;
            if (narratorBefore) {
              pushNarration(narratorBefore, true);
            } else {
              const leading =
                i === 0 ? extractLeadingSpeakerBeforeAction(beforeQuote) : null;
              if (leading) {
                speaker = resolveSpeakerName(
                  leading.speakerName,
                  opts?.mainCharacterName
                );
                wasExplicit = true;
                pushNarration(leading.rest);
              } else {
                pushNarration(beforeQuote);
              }
            }
          }
          let insideQuote = part
            .slice(openQuoteIdx + 1)
            .replace(/\*+$/g, "")
            .trim();
          if (insideQuote && speaker === null && !wasExplicit) {
            if (
              opts?.isStreaming &&
              isIncompleteLeadingSpeakerInDialogue(insideQuote)
            ) {
              insideQuote = "";
            } else {
              const inside = extractLeadingSpeakerFromDialogue(insideQuote);
              if (inside) {
                speaker = resolveSpeakerName(
                  inside.speakerName,
                  opts?.mainCharacterName
                );
                insideQuote = inside.cleanedText;
              } else if (
                !lastActionWasNarrator &&
                opts?.knownSpeakers &&
                opts.knownSpeakers.length > 0 &&
                lastActionText
              ) {
                speaker = inferSpeakerFromActionText(
                  lastActionText,
                  opts.knownSpeakers,
                  opts.mainCharacterName
                );
              }
            }
          }
          if (insideQuote) {
            segments.push({ kind: "dialogue", text: insideQuote, speaker });
            lastActionText = "";
            lastActionWasNarrator = false;
          }
        } else if (i < parts.length - 1) {
          const prefix = extractTrailingSpeakerPrefix(part);
          if (prefix) {
            pushNarration(prefix.before);
            pendingSpeaker = resolveSpeakerName(
              prefix.speakerName,
              opts?.mainCharacterName
            );
            pendingSpeakerExplicit = true;
          } else {
            const narratorBefore =
              i === 0 ? extractLeadingNarratorPrefix(part) : null;
            if (narratorBefore) {
              pushNarration(narratorBefore, true);
              pendingSpeaker = null;
              pendingSpeakerExplicit = false;
            } else {
              const leading =
                i === 0 ? extractLeadingSpeakerBeforeAction(part) : null;
              if (leading) {
                pushNarration(leading.rest);
                pendingSpeaker = resolveSpeakerName(
                  leading.speakerName,
                  opts?.mainCharacterName
                );
                pendingSpeakerExplicit = true;
              } else {
                pushNarration(part);
                pendingSpeaker = null;
                pendingSpeakerExplicit = false;
              }
            }
          }
        } else if (opts?.isStreaming && lineIdx === lines.length - 1) {
          const prefix = extractTrailingSpeakerPrefix(part);
          if (prefix) {
            pushNarration(prefix.before);
          } else {
            const leading =
              i === 0 ? extractLeadingSpeakerBeforeAction(part) : null;
            if (leading) {
              pushNarration(leading.rest);
            } else {
              pushNarration(part);
            }
          }
        } else {
          const leading =
            i === 0 ? extractLeadingSpeakerBeforeAction(part) : null;
          if (leading) {
            pushNarration(leading.rest);
            carriedSpeaker = resolveSpeakerName(
              leading.speakerName,
              opts?.mainCharacterName
            );
            carriedSpeakerExplicit = true;
          } else {
            pushNarration(part);
          }
        }
      }
    }
  }

  if (segments.length > 0) return segments;
  if (opts?.isStreaming) return [];
  return [{ kind: "dialogue", text: trimmed, speaker: null }];
}