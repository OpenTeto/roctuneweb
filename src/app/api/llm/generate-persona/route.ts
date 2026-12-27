import { NextRequest, NextResponse } from "next/server";
import { callUtilityLLM } from "@/lib/llm/utility-client";
import { requireAuthenticatedUid } from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

interface GeneratePersonaBody {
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

async function callUtilityPersona(
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<Record<string, unknown> | null> {
  const content = await callUtilityLLM({
    systemPrompt,
    userPrompt,
    signal,
    temperature: 0.65,
    maxTokens: 450,
    jsonMode: true,
    timeoutMs: 25000,
    validate: (c) => Boolean(extractJsonObject(c)),
  });
  return content ? extractJsonObject(content) : null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  let body: GeneratePersonaBody;
  try {
    body = (await req.json()) as GeneratePersonaBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const idea = body.idea?.trim();
  if (!idea) {
    return NextResponse.json(
      { error: "Please enter a persona idea." },
      { status: 400 }
    );
  }

  const systemPrompt = [
    "You write simple, clean, concise roleplay user persona profiles in plain English (even if the user prompt is in Turkish or another language).",
    "STYLE RULES:",
    "- Keep it super short, casual, and scannable — NO long paragraphs, NO poetic prose, NO filler.",
    "- Use short comma-separated phrases, just like a quick profile card.",
    "- Stay faithful to every detail the user asks for; fill in natural, grounded details only for missing fields.",
    "- Return ONLY a valid JSON object with these exact keys:",
    "  - name: string (short display name, max 40 chars)",
    "  - age: string (short age, e.g. '19' or '22')",
    "  - personality: string (3-6 short comma-separated traits)",
    "  - appearance: string (height/build, style/clothes, 2-4 concise visual details)",
    "  - likes: string (3-6 short comma-separated things they like)",
    "  - dislikes: string (2-4 short comma-separated things they dislike)",
    "  - extra: string (optional 1 short line ONLY if the user mentioned a specific job/situation/note; otherwise '')",
  ].join("\n");

  const userPrompt = `Persona idea: ${idea}`;

  try {
    const parsed = await callUtilityPersona(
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

    const str = (v: unknown, max = 300): string => {
      if (typeof v === "string") return v.replace(/\r?\n/g, " ").trim().slice(0, max);
      if (typeof v === "number") return String(v).slice(0, max);
      if (Array.isArray(v)) {
        return v
          .map((x) => (typeof x === "string" ? x.trim() : ""))
          .filter(Boolean)
          .join(", ")
          .slice(0, max);
      }
      return "";
    };

    const name = str(parsed.name, 80) || "User";
    const age = str(parsed.age, 40);
    const personality = str(parsed.personality, 400);
    const appearance = str(parsed.appearance, 400);
    const likes = str(parsed.likes, 400);
    const dislikes = str(parsed.dislikes, 400);
    const extra = str(parsed.extra, 300);

    const lines = [
      `Name: ${name}`,
      age ? `Age: ${age}` : "",
      personality ? `Personality: ${personality}` : "",
      appearance ? `Appearance: ${appearance}` : "",
      likes ? `Likes: ${likes}` : "",
      dislikes ? `Dislikes: ${dislikes}` : "",
      extra ? `Notes: ${extra}` : "",
    ].filter(Boolean);

    return NextResponse.json({
      persona: {
        name,
        description: lines.join("\n").slice(0, 3000),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Persona generation failed" },
      { status: 502 }
    );
  }
}
