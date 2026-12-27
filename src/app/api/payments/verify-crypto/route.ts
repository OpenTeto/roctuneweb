import { NextRequest, NextResponse } from "next/server";
import { getUserTierSnapshot, requireAuthenticatedUid } from "@/lib/tiers/server";
import { isPaymentNetwork } from "@/lib/payments/config";
import {
  fetchEthTransactionReceipt,
  findPaymentByTxHash,
  getPaymentByOrderId,
  markPaidAndGrantTier,
  PaymentError,
  requireMerchantWallet,
} from "@/lib/payments/server";
import {
  isValidTxHash,
  normalizeTxHash,
  verifyUsdcTransferReceipt,
} from "@/lib/payments/verify";

export const dynamic = "force-dynamic";

interface VerifyCryptoBody {
  orderId?: unknown;
  network?: unknown;
  txHash?: unknown;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUid(req);
  if (auth instanceof Response) return auth;
  const uid = auth;

  let body: VerifyCryptoBody;
  try {
    body = (await req.json()) as VerifyCryptoBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json(
      { error: "orderId is required.", code: "INVALID_ORDER" },
      { status: 400 }
    );
  }

  if (!isPaymentNetwork(body.network)) {
    return NextResponse.json(
      { error: "Select Base or Polygon network.", code: "INVALID_NETWORK" },
      { status: 400 }
    );
  }

  if (!isValidTxHash(body.txHash)) {
    return NextResponse.json(
      {
        error: "Enter a valid transaction hash (0x followed by 64 hex characters).",
        code: "INVALID_TX_HASH",
      },
      { status: 400 }
    );
  }

  const txHash = normalizeTxHash(body.txHash);
  const network = body.network;

  try {
    const merchantWallet = requireMerchantWallet();
    const order = await getPaymentByOrderId(orderId);
    if (!order) {
      return NextResponse.json(
        { error: "Payment order not found.", code: "ORDER_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (order.userId !== uid) {
      return NextResponse.json(
        { error: "You do not have permission to verify this order.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    if (order.status === "paid") {
      const tierSnapshot = await getUserTierSnapshot(uid);
      return NextResponse.json(
        { ok: true, alreadyPaid: true, orderId: order.orderId, tierSnapshot },
        { status: 200 }
      );
    }

    if (order.status === "expired") {
      return NextResponse.json(
        {
          error: "This order has expired. Please start a new payment.",
          code: "ORDER_EXPIRED",
        },
        { status: 409 }
      );
    }

    const existing = await findPaymentByTxHash(txHash);
    if (existing) {
      return NextResponse.json(
        {
          error: "This transaction hash has already been used.",
          code: "TX_ALREADY_USED",
        },
        { status: 409 }
      );
    }

    const receipt = await fetchEthTransactionReceipt(network, txHash);
    if (!receipt) {
      return NextResponse.json(
        {
          error:
            "Transaction not confirmed on-chain yet. Wait a few seconds and tap Verify payment again.",
          code: "TX_PENDING",
        },
        { status: 409 }
      );
    }

    const check = verifyUsdcTransferReceipt({
      receipt,
      network,
      merchantAddress: merchantWallet,
      expectedUsd: order.expectedUsd,
      toleranceRatio: 0.02,
    });

    if (!check.ok) {
      return NextResponse.json(
        { error: check.error, code: check.code },
        { status: 422 }
      );
    }

    const result = await markPaidAndGrantTier({
      order,
      txHash,
      networkOverride: network,
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyPaid: result.alreadyPaid,
        orderId: order.orderId,
        receivedUsd: check.receivedUsd,
        tierSnapshot: result.snapshot,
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
      err instanceof Error ? err.message : "Could not verify payment.";
    return NextResponse.json(
      { error: message, code: "VERIFY_ERROR" },
      { status: 500 }
    );
  }
}
