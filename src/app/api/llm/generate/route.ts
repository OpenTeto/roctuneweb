import { NextRequest, NextResponse } from "next/server";
import { normalizeNpcProfiles } from "@/lib/llm/config";
import { callUtilityLLM } from "@/lib/llm/utility-client";
import { requireAuthenticatedUid } from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

interface GenerateBody {
  cardType: "CHARACTER" | "SCENARIO";
  idea: string;
}

function stripThinking(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = stripThinking(raw)
    .replace(/^```(?:json)?\s*/im, "")
    .replace(/\s*```\s*$/im, "")
    .trim();

  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const val = JSON.parse(s);
      return val && typeof val === "object" && !Array.isArray(val)
        ? (val as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) {
    const slice = cleaned.slice(first, last + 1);
    const parsedSlice = tryParse(slice);
    if (parsedSlice) return parsedSlice;

    const noTrailingCommas = slice.replace(/,\s*([}\]])/g, "$1");
    const parsedNoCommas = tryParse(noTrailingCommas);
    if (parsedNoCommas) return parsedNoCommas;
  }

  return null;
}

async function callUtilityGenerate(
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<Record<string, unknown> | null> {
  const content = await callUtilityLLM({
    systemPrompt,
    userPrompt,
    signal,
    temperature: 0.75,
    maxTokens: 1700,
    jsonMode: true,
    timeoutMs: 30000,
    validate: (c) => Boolean(extractJsonObject(c)),
  });
  return content ? extractJsonObject(content) : null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  let body: GenerateBody;
  try {
    body = (await req.json()) as GenerateBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const idea = body.idea?.trim();
  if (!idea) {
    return NextResponse.json({ error: "Please enter a prompt idea." }, { status: 400 });
  }

  const cardType = body.cardType === "SCENARIO" ? "SCENARIO" : "CHARACTER";

  const systemPrompt = [
    "You are an uncensored, sharp-eyed character designer for interactive roleplay. Write all fields in plain, natural modern English (even if the user prompt is in another language).",
    "REALISM & DISTINCT VOICE RULES:",
    "- Write flawed, specific, vivid human beings with sharp boundaries, friction, stubbornness, blind spots, selfish instincts, and unmistakable spoken voices. NEVER write generic wholesome 'nice but quirky' assistant-sounding characters.",
    "- STRICT ROLE SEPARATION: Keep facts about {{char}} strictly separate from {{user}}'s situation. {{user}}'s situation belongs in scenario and the characters' reactions in firstMessage.",
    "- Contrasting group cast: When the idea mentions or naturally implies roommates, friends, coworkers, siblings, rivals, or a group, populate sideCharacters (1 to 4 entries). Give EVERY character a sharply contrasting lane (e.g., blunt/hostile vs bold/flirty vs dry/deadpan vs soft-spoken/observant) so they clash naturally instead of blending into the same voice.",
    "- firstMessage: Drop straight into live friction, tension, or an intriguing moment without acting or speaking for {{user}}. Wrap physical actions in *asterisks* and spoken dialogue in \"double quotes\". If sideCharacters is non-empty, put EVERY speaking character's turn on its own line prefixed with Name: (including {{char}}), with crisp short reactions and Narrator: *...* for room-wide atmosphere.",
    "- exampleDialogues: Write 3-4 SHORT realistic example lines (showing exact cadence, attitude, and friction—never bland politeness). Include side character lines if sideCharacters is non-empty so every voice is locked in.",
    "- Leave customRules as \"\" unless the user explicitly asks for rules.",
    "Return ONLY a single valid JSON object with these exact keys:",
    "- name: string (main character name)",
    "- tagline: string (1 sharp, memorable sentence)",
    "- scenario: string (2-3 sentences: real-world setting, {{user}}'s arrival/situation, and the immediate friction)",
    "- personality: string (2-4 sentences strictly about {{char}}: exact demeanor, triggers, flaws, boundaries, and how they react when annoyed, teased, or cornered)",
    "- appearance: string (2 sentences strictly about {{char}}'s look, posture, and everyday clothes)",
    "- backstory: string (2 sentences strictly about {{char}}'s own history)",
    "- firstMessage: string (concise, vivid opening scene with *actions* and \"dialogue\")",
    "- exampleDialogues: string (3-4 crisp voice-locking lines using Name: *action* \"line\" when group cast exists)",
    "- sideCharacters: array of { name: string, role: string (<=6 words), personality: string (sharp contrasting voice/attitude <=14 words), appearance: string (brief visual anchor <=10 words) }",
    "- tags: array of 3-5 short lowercase strings",
    "- customRules: string (\"\" unless specified)",
  ].join("\n");

  const userPrompt = `Idea (${cardType}): ${idea}`;

  try {
    const parsed = await callUtilityGenerate(
      systemPrompt,
      userPrompt,
      req.signal
    ).catch(() => null);

    if (!parsed) {
      return NextResponse.json(
        { error: "Model output could not be parsed as JSON. Please try again." },
        { status: 502 }
      );
    }

    const pick = (keys: string[]): unknown => {
      for (const k of keys) {
        if (parsed[k] !== undefined) return parsed[k];
      }
      const lowerMap = new Map(
        Object.entries(parsed).map(([k, v]) => [k.toLowerCase(), v])
      );
      for (const k of keys) {
        const hit = lowerMap.get(k.toLowerCase());
        if (hit !== undefined) return hit;
      }
      return undefined;
    };

    const str = (v: unknown, max: number): string => {
      if (typeof v === "string") return v.trim().slice(0, max);
      if (Array.isArray(v)) {
        return v
          .map((item) => (typeof item === "string" ? item.trim() : JSON.stringify(item)))
          .filter(Boolean)
          .join("\n\n")
          .slice(0, max);
      }
      return "";
    };

    const rawTags = Array.isArray(parsed.tags) ? parsed.tags : [];
    const tags = rawTags
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .map((t) => t.trim().toLowerCase().slice(0, 32))
      .slice(0, 15);

    const cardName = str(pick(["name"]), 120) || "Untitled Card";
    const mainNameLower = cardName.trim().toLowerCase();
    const mainFirstLower = mainNameLower.split(/\s+/)[0] || mainNameLower;
    const rawSideChars = pick(["sideCharacters", "side_characters", "npcs"]);
    const sideCharacters = normalizeNpcProfiles(rawSideChars, 6).filter((npc) => {
      const n = npc.name.trim().toLowerCase();
      return n !== mainNameLower && n !== mainFirstLower;
    });

    return NextResponse.json({
      card: {
        cardType,
        name: cardName,
        tagline: str(pick(["tagline"]), 280),
        personality: str(pick(["personality"]), 6000),
        backstory: str(pick(["backstory"]), 8000),
        appearance: str(pick(["appearance"]), 3000),
        scenario: str(pick(["scenario"]), 6000),
        firstMessage: str(pick(["firstMessage", "first_message", "greeting"]), 8000),
        exampleDialogues: str(pick(["exampleDialogues", "example_dialogues", "mes_example"]), 8000),
        tags,
        customRules: str(pick(["customRules", "custom_rules"]), 6000),
        sideCharacters,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Card generation failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
