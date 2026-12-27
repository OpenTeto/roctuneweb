import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/tiers/server";
import {
  getPaymentPlan,
  isPaymentMethod,
  isPaymentNetwork,
  isPlanCode,
  USDC_NETWORKS,
} from "@/lib/payments/config";
import type { PaymentNetwork } from "@/lib/payments/config";
import {
  createCardGatewaySession,
  createPendingPayment,
  getPaymentEnv,
  PaymentError,
  requireMerchantWallet,
} from "@/lib/payments/server";

export const dynamic = "force-dynamic";

interface CreatePaymentBody {
  planCode?: unknown;
  method?: unknown;
  network?: unknown;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof Response) return auth;
  const { uid, email } = auth;

  let body: CreatePaymentBody;
  try {
    body = (await req.json()) as CreatePaymentBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  if (!isPlanCode(body.planCode)) {
    return NextResponse.json(
      { error: "Invalid planCode.", code: "INVALID_PLAN" },
      { status: 400 }
    );
  }

  if (!isPaymentMethod(body.method)) {
    return NextResponse.json(
      { error: "Invalid payment method.", code: "INVALID_METHOD" },
      { status: 400 }
    );
  }

  const network: PaymentNetwork =
    body.method === "card"
      ? "polygon"
      : isPaymentNetwork(body.network)
        ? body.network
        : "base";

  const plan = getPaymentPlan(body.planCode);

  try {
    const walletAddress = requireMerchantWallet();
    if (body.method === "card" && !getPaymentEnv().callbackSecret) {
      throw new PaymentError(
        "Card checkout is not configured yet.",
        503,
        "PAYMENTS_NOT_CONFIGURED"
      );
    }

    const order = await createPendingPayment({
      userId: uid,
      planCode: plan.code,
      method: body.method,
      network,
    });

    if (body.method === "card") {
      const { checkoutUrl } = await createCardGatewaySession({
        orderId: order.orderId,
        expectedUsd: plan.expectedUsd,
        email,
      });

      return NextResponse.json(
        {
          orderId: order.orderId,
          planCode: plan.code,
          tier: plan.tier,
          durationDays: plan.durationDays,
          method: "card",
          network: "polygon",
          expectedUsd: plan.expectedUsd,
          checkoutUrl,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        orderId: order.orderId,
        planCode: plan.code,
        tier: plan.tier,
        durationDays: plan.durationDays,
        method: "crypto",
        network,
        expectedUsd: plan.expectedUsd,
        walletAddress,
        networks: {
          base: {
            id: USDC_NETWORKS.base.id,
            name: USDC_NETWORKS.base.name,
            chainId: USDC_NETWORKS.base.chainId,
            usdcContract: USDC_NETWORKS.base.usdcContract,
            decimals: USDC_NETWORKS.base.decimals,
          },
          polygon: {
            id: USDC_NETWORKS.polygon.id,
            name: USDC_NETWORKS.polygon.name,
            chainId: USDC_NETWORKS.polygon.chainId,
            usdcContract: USDC_NETWORKS.polygon.usdcContract,
            decimals: USDC_NETWORKS.polygon.decimals,
          },
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof PaymentError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    const message =
      err instanceof Error ? err.message : "Could not create payment order.";
    return NextResponse.json(
      { error: message, code: "PAYMENT_CREATE_FAILED" },
      { status: 500 }
    );
  }
}
