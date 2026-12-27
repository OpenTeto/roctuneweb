import { NextRequest, NextResponse } from "next/server";
import {
  getUserTierSnapshot,
  hasMobileTierGrant,
  requireAuthenticatedUid,
} from "@/lib/tiers/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;

  try {
    const snapshot = await getUserTierSnapshot(auth, hasMobileTierGrant(req));
    return NextResponse.json(snapshot, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load account tier.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
