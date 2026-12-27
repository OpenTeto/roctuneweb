import "server-only";
import crypto from "node:crypto";
import {
  APPWRITE_TABLES,
  qEqual,
  serverCreateRow,
  serverGetRow,
  serverListAllRows,
  ServerRow,
  serverUpdateRow,
} from "@/lib/appwrite/server";
import { getUserTierSnapshot, grantTier } from "@/lib/tiers/server";
import type { UserTierSnapshot } from "@/lib/tiers/config";
import {
  getPaymentPlan,
  isPaymentMethod,
  isPaymentNetwork,
  USDC_NETWORKS,
} from "./config";
import type {
  PaymentMethod,
  PaymentNetwork,
  PaymentStatus,
  PlanCode,
} from "./config";
import {
  buildCardGatewayUrls,
  EvmTransactionReceipt,
  isValidEvmAddress,
  normalizeTxHash,
} from "./verify";

export interface PaymentRecord {
  orderId: string;
  userId: string;
  tier: "kohai" | "shinobi";
  durationDays: number;
  method: PaymentMethod;
  network: PaymentNetwork;
  expectedUsd: number;
  status: PaymentStatus;
  txHash: string | null;
  createdAt: number;
  paidAt: number | null;
}

export class PaymentError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "PaymentError";
    this.status = status;
    this.code = code;
  }
}

export function getPaymentEnv() {
  const merchantWallet = (process.env.MERCHANT_WALLET_ADDRESS || "").trim();
  const callbackSecret = (process.env.PAYMENT_CALLBACK_SECRET || "").trim();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://norys.lol")
    .trim()
    .replace(/\/+$/, "");
  const cardGatewayBaseUrl = (
    process.env.CARD_GATEWAY_BASE_URL || "https://api.card2crypto.org"
  )
    .trim()
    .replace(/\/+$/, "");
  const checkoutBaseUrl = cardGatewayBaseUrl.toLowerCase().includes("paygate.to")
    ? "https://checkout.paygate.to"
    : "https://pay.card2crypto.org";

  return {
    merchantWallet,
    callbackSecret,
    appUrl,
    cardGatewayBaseUrl,
    checkoutBaseUrl,
  };
}

export function requireMerchantWallet(): string {
  const { merchantWallet } = getPaymentEnv();
  if (!isValidEvmAddress(merchantWallet)) {
    throw new PaymentError(
      "Payments are not configured yet. Please check back shortly.",
      503,
      "PAYMENTS_NOT_CONFIGURED"
    );
  }
  return merchantWallet;
}

function rowToPayment(row: ServerRow): PaymentRecord {
  const tier = row.tier === "shinobi" ? "shinobi" : "kohai";
  const status: PaymentStatus =
    row.status === "paid"
      ? "paid"
      : row.status === "expired"
        ? "expired"
        : "pending";
  return {
    orderId:
      typeof row.orderId === "string" && row.orderId ? row.orderId : row.$id,
    userId: typeof row.userId === "string" ? row.userId : "",
    tier,
    durationDays:
      typeof row.durationDays === "number" && Number.isFinite(row.durationDays)
        ? Math.round(row.durationDays)
        : 30,
    method: isPaymentMethod(row.method) ? row.method : "crypto",
    network: isPaymentNetwork(row.network) ? row.network : "polygon",
    expectedUsd:
      typeof row.expectedUsd === "number" && Number.isFinite(row.expectedUsd)
        ? row.expectedUsd
        : 0,
    status,
    txHash:
      typeof row.txHash === "string" && row.txHash.trim()
        ? row.txHash.trim()
        : null,
    createdAt:
      typeof row.createdAt === "number" && Number.isFinite(row.createdAt)
        ? row.createdAt
        : 0,
    paidAt:
      typeof row.paidAt === "number" && Number.isFinite(row.paidAt)
        ? row.paidAt
        : null,
  };
}

export function generateOrderId(): string {
  return `pay_${crypto.randomBytes(12).toString("hex")}`;
}

export async function createPendingPayment(params: {
  userId: string;
  planCode: PlanCode;
  method: PaymentMethod;
  network: PaymentNetwork;
}): Promise<PaymentRecord> {
  const plan = getPaymentPlan(params.planCode);
  const orderId = generateOrderId();
  const createdAt = Date.now();

  const row = await serverCreateRow(
    APPWRITE_TABLES.payments,
    orderId,
    {
      orderId,
      userId: params.userId,
      tier: plan.tier,
      durationDays: plan.durationDays,
      method: params.method,
      network: params.network,
      expectedUsd: plan.expectedUsd,
      status: "pending",
      txHash: null,
      createdAt,
      paidAt: null,
    },
    []
  );

  return rowToPayment(row);
}

export async function getPaymentByOrderId(
  orderId: string
): Promise<PaymentRecord | null> {
  const safeId = orderId.trim();
  if (!safeId || safeId.length > 64 || safeId.includes("/")) return null;
  const row = await serverGetRow(APPWRITE_TABLES.payments, safeId);
  return row ? rowToPayment(row) : null;
}

export async function findPaymentByTxHash(
  txHash: string
): Promise<PaymentRecord | null> {
  const normalized = normalizeTxHash(txHash);
  if (!normalized) return null;
  const rows = await serverListAllRows(APPWRITE_TABLES.payments, [
    qEqual("txHash", normalized),
  ]);
  return rows.length > 0 ? rowToPayment(rows[0]) : null;
}

export async function markPaidAndGrantTier(params: {
  order: PaymentRecord;
  txHash?: string | null;
  networkOverride?: PaymentNetwork;
}): Promise<{ alreadyPaid: boolean; snapshot: UserTierSnapshot }> {
  const { order, networkOverride } = params;

  if (order.status === "paid") {
    const snapshot = await getUserTierSnapshot(order.userId);
    return { alreadyPaid: true, snapshot };
  }

  if (order.status === "expired") {
    throw new PaymentError(
      "This payment order has expired. Please start a new checkout.",
      409,
      "ORDER_EXPIRED"
    );
  }

  const normalizedTxHash =
    params.txHash && params.txHash.trim()
      ? normalizeTxHash(params.txHash)
      : null;

  if (normalizedTxHash) {
    const existingTx = await findPaymentByTxHash(normalizedTxHash);
    if (existingTx && existingTx.orderId !== order.orderId) {
      throw new PaymentError(
        "This transaction hash has already been used for another order.",
        409,
        "TX_ALREADY_USED"
      );
    }
  }

  const updatePayload: Record<string, unknown> = {
    status: "paid",
    txHash: normalizedTxHash,
    paidAt: Date.now(),
  };
  if (networkOverride) {
    updatePayload.network = networkOverride;
  }

  try {
    await serverUpdateRow(
      APPWRITE_TABLES.payments,
      order.orderId,
      updatePayload
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("(409)")) {
      throw new PaymentError(
        "This transaction hash has already been used for another order.",
        409,
        "TX_ALREADY_USED"
      );
    }
    throw err;
  }

  const snapshot = await grantTier(
    order.userId,
    order.tier,
    order.durationDays
  );

  return { alreadyPaid: false, snapshot };
}

export async function createCardGatewaySession(params: {
  orderId: string;
  expectedUsd: number;
  email?: string | null;
}): Promise<{ checkoutUrl: string; addressIn: string }> {
  const env = getPaymentEnv();
  const merchantWallet = requireMerchantWallet();
  if (!env.callbackSecret) {
    throw new PaymentError(
      "Card checkout is not configured yet.",
      503,
      "PAYMENTS_NOT_CONFIGURED"
    );
  }

  const callbackUrl = `${env.appUrl}/api/payments/callback?orderId=${encodeURIComponent(
    params.orderId
  )}&secret=${encodeURIComponent(env.callbackSecret)}`;

  const fallbackEmail = `user-${params.orderId.slice(-8)}@norys.lol`;
  const checkoutEmail =
    typeof params.email === "string" && params.email.trim().includes("@")
      ? params.email.trim()
      : fallbackEmail;

  const { walletEndpoint } = buildCardGatewayUrls({
    apiBaseUrl: env.cardGatewayBaseUrl,
    checkoutBaseUrl: env.checkoutBaseUrl,
    merchantWallet,
    callbackUrl,
    expectedUsd: params.expectedUsd,
    email: checkoutEmail,
  });

  const res = await fetch(walletEndpoint, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new PaymentError(
      `Card gateway returned ${res.status}. Please try Direct Crypto (USDC) or retry shortly.`,
      502,
      "GATEWAY_ERROR"
    );
  }

  const json = (await res.json().catch(() => null)) as {
    address_in?: unknown;
  } | null;

  const addressIn =
    typeof json?.address_in === "string" ? json.address_in.trim() : "";

  if (!addressIn) {
    throw new PaymentError(
      "Card gateway did not return a checkout session. Please try again.",
      502,
      "GATEWAY_INVALID_RESPONSE"
    );
  }

  const { checkoutUrl } = buildCardGatewayUrls({
    apiBaseUrl: env.cardGatewayBaseUrl,
    checkoutBaseUrl: env.checkoutBaseUrl,
    merchantWallet,
    callbackUrl,
    addressIn,
    expectedUsd: params.expectedUsd,
    email: checkoutEmail,
  });

  if (!checkoutUrl) {
    throw new PaymentError(
      "Could not construct card checkout URL.",
      502,
      "GATEWAY_INVALID_RESPONSE"
    );
  }

  return { checkoutUrl, addressIn };
}

export async function fetchEthTransactionReceipt(
  network: PaymentNetwork,
  txHash: string
): Promise<EvmTransactionReceipt | null> {
  const netCfg = USDC_NETWORKS[network];
  const normalizedHash = normalizeTxHash(txHash);
  let sawSuccessfulRpc = false;

  for (const rpcUrl of netCfg.rpcUrls) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getTransactionReceipt",
          params: [normalizedHash],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        continue;
      }

      const json = (await res.json().catch(() => null)) as {
        result?: EvmTransactionReceipt | null;
        error?: { message?: string };
      } | null;

      if (!json || json.error) {
        continue;
      }

      sawSuccessfulRpc = true;
      if (json.result) {
        return json.result;
      }
    } catch {
      // Try next public RPC endpoint
    }
  }

  if (!sawSuccessfulRpc) {
    throw new PaymentError(
      `Could not reach ${netCfg.name} RPC to verify the transaction. Please try again in a moment.`,
      502,
      "RPC_UNAVAILABLE"
    );
  }

  return null;
}
