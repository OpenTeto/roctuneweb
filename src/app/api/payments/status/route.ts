import { NextRequest, NextResponse } from "next/server";
import { getUserTierSnapshot, requireAuthenticatedUid } from "@/lib/tiers/server";
import { getPaymentByOrderId } from "@/lib/payments/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;
  const uid = auth;

  const orderId = (req.nextUrl.searchParams.get("orderId") || "").trim();
  if (!orderId) {
    return NextResponse.json(
      { error: "orderId is required.", code: "INVALID_ORDER" },
      { status: 400 }
    );
  }

  try {
    const order = await getPaymentByOrderId(orderId);
    if (!order) {
      return NextResponse.json(
        { error: "Order not found.", code: "ORDER_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (order.userId !== uid) {
      return NextResponse.json(
        { error: "Forbidden.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const tierSnapshot =
      order.status === "paid" ? await getUserTierSnapshot(uid) : null;

    return NextResponse.json(
      {
        orderId: order.orderId,
        status: order.status,
        tier: order.tier,
        durationDays: order.durationDays,
        expectedUsd: order.expectedUsd,
        method: order.method,
        network: order.network,
        paidAt: order.paidAt,
        tierSnapshot,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not load payment status.";
    return NextResponse.json(
      { error: message, code: "STATUS_ERROR" },
      { status: 500 }
    );
  }
}
