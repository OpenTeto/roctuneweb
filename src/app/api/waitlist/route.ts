import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

const ipHits = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now > entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = (forwarded?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();

  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again in a few minutes." },
      { status: 429 }
    );
  }

  let body: { email?: unknown; source?: unknown };
  try {
    body = (await req.json()) as { email?: unknown; source?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const source =
    typeof body.source === "string" && body.source.trim()
      ? body.source.trim().slice(0, 64)
      : "landing";

  const endpoint = (process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ?? "").trim().replace(/\/+$/, "");
  const projectId = (process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ?? "").trim();
  const databaseId = (process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "rocturne").trim();
  const apiKey = (process.env.APPWRITE_API_KEY ?? "").trim();

  if (!endpoint || !projectId || !apiKey) {
    return NextResponse.json(
      { error: "Waitlist is temporarily unavailable. Please try again later." },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(
      `${endpoint}/tablesdb/${encodeURIComponent(databaseId)}/tables/waitlist/rows`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Appwrite-Project": projectId,
          "X-Appwrite-Key": apiKey,
        },
        body: JSON.stringify({
          rowId: "unique()",
          data: {
            email,
            source,
            createdAt: new Date().toISOString(),
          },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (res.status === 409) {
      return NextResponse.json({ ok: true, alreadyJoined: true });
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: "Could not save your email right now. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, alreadyJoined: false });
  } catch {
    return NextResponse.json(
      { error: "Could not reach the waitlist server. Please try again." },
      { status: 502 }
    );
  }
}
