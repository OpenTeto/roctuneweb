import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Minimal CORS layer for the Norys mobile (Expo) app.
 *
 * - Native React Native fetch sends no Origin, so it is unaffected.
 * - Expo web / relay / tunneled development origins do send one; we allow them
 *   on `/api/*` (auth is Bearer JWT, never cookies, so a wildcard is safe).
 * - Preflight OPTIONS is answered here with 204 without touching route auth or
 *   tier enforcement.
 */
export function middleware(req: NextRequest) {
  const origin = req.headers.get("origin") ?? "*";

  const corsHeaders: Record<string, string> = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, X-Appwrite-Project, X-Appwrite-Session",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };

  if (req.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers: corsHeaders });
  }

  const res = NextResponse.next();
  for (const [key, value] of Object.entries(corsHeaders)) {
    res.headers.set(key, value);
  }
  return res;
}

export const config = {
  matcher: "/api/:path*",
};
