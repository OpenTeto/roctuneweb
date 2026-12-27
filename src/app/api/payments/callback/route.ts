import { NextRequest, NextResponse } from "next/server";
import {
  getPaymentByOrderId,
  getPaymentEnv,
  markPaidAndGrantTier,
  PaymentError,
} from "@/lib/payments/server";
import {
  isCallbackAmountValid,
  parseCallbackParams,
  verifyCallbackSecret,
} from "@/lib/payments/verify";

export const dynamic = "force-dynamic";

async function handleCallback(
  req: NextRequest,
  body: Record<string, unknown> | null
) {
  const { callbackSecret } = getPaymentEnv();
  if (!callbackSecret) {
    return NextResponse.json(
      { error: "Callback secret is not configured.", code: "NOT_CONFIGURED" },
      { status: 503 }
    );
  }

  const parsed = parseCallbackParams(req.nextUrl.searchParams, body);

  if (!verifyCallbackSecret(parsed.secret, callbackSecret)) {
    return NextResponse.json(
      { error: "Invalid callback secret.", code: "FORBIDDEN" },
      { status: 403 }
    );
  }

  if (!parsed.orderId) {
    return NextResponse.json(
      { error: "Missing orderId.", code: "INVALID_ORDER" },
      { status: 400 }
    );
  }

  try {
    const order = await getPaymentByOrderId(parsed.orderId);
    if (!order) {
      return NextResponse.json(
        { error: "Order not found.", code: "ORDER_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (order.status === "paid") {
      return NextResponse.json(
        {
          ok: true,
          idempotent: true,
          orderId: order.orderId,
          tier: order.tier,
          durationDays: order.durationDays,
        },
        { status: 200 }
      );
    }

    if (order.status === "expired") {
      return NextResponse.json(
        { error: "Order expired.", code: "ORDER_EXPIRED" },
        { status: 409 }
      );
    }

    if (!isCallbackAmountValid(parsed.paidAmount, order.expectedUsd, 0.05)) {
      return NextResponse.json(
        {
          error: "Paid amount is missing or below expected order total.",
          code: "INVALID_AMOUNT",
        },
        { status: 400 }
      );
    }

    await markPaidAndGrantTier({
      order,
      txHash: parsed.txHash,
    });

    return NextResponse.json(
      {
        ok: true,
        orderId: order.orderId,
        tier: order.tier,
        durationDays: order.durationDays,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof PaymentError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    const message =
      err instanceof Error ? err.message : "Callback processing failed.";
    return NextResponse.json(
      { error: message, code: "CALLBACK_ERROR" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCallback(req, null);
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> | null = null;
  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  } else if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const fd = await req.formData().catch(() => null);
    if (fd) {
      const obj: Record<string, unknown> = {};
      fd.forEach((v, k) => {
        if (typeof v === "string") obj[k] = v;
      });
      body = obj;
    }
  }
  return handleCallback(req, body);
}
