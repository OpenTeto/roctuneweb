import type { SubscriptionTier } from "../tiers/config";

export type PlanCode = "kohai_30" | "kohai_90" | "shinobi_30";
export type PaymentMethod = "card" | "crypto";
export type PaymentNetwork = "polygon" | "base";
export type PaymentStatus = "pending" | "paid" | "expired";

export interface PaymentPlanDef {
  code: PlanCode;
  tier: Exclude<SubscriptionTier, "free">;
  label: string;
  shortLabel: string;
  durationDays: 30 | 90;
  expectedUsd: number;
  regularUsd: number;
  recommendedForCard?: boolean;
}

/**
 * Server-authoritative payment plans & prices.
 * Never trust price/tier/duration sent by the client.
 */
export const PAYMENT_PLANS: Record<PlanCode, PaymentPlanDef> = {
  kohai_30: {
    code: "kohai_30",
    tier: "kohai",
    label: "Kohai · 30-Day Pass",
    shortLabel: "30-Day Pass",
    durationDays: 30,
    expectedUsd: 3.99,
    regularUsd: 4.99,
  },
  kohai_90: {
    code: "kohai_90",
    tier: "kohai",
    label: "Kohai · 3-Month Pass",
    shortLabel: "3-Month Pass",
    durationDays: 90,
    expectedUsd: 10.99,
    regularUsd: 14.97,
    recommendedForCard: true,
  },
  shinobi_30: {
    code: "shinobi_30",
    tier: "shinobi",
    label: "Shinobi · 30-Day Pass",
    shortLabel: "30-Day Pass",
    durationDays: 30,
    expectedUsd: 12.99,
    regularUsd: 14.99,
  },
};

export interface UsdcNetworkConfig {
  id: PaymentNetwork;
  name: string;
  chainId: number;
  usdcContract: string;
  /** Lowercased contract addresses accepted as legitimate USDC on this chain. */
  acceptedContracts: readonly string[];
  decimals: number;
  explorerTxUrlPrefix: string;
  rpcUrls: readonly string[];
}

export const USDC_NETWORKS: Record<PaymentNetwork, UsdcNetworkConfig> = {
  base: {
    id: "base",
    name: "Base",
    chainId: 8453,
    usdcContract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    acceptedContracts: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
    decimals: 6,
    explorerTxUrlPrefix: "https://basescan.org/tx/",
    rpcUrls: [
      "https://base-rpc.publicnode.com",
      "https://mainnet.base.org",
      "https://1rpc.io/base",
    ],
  },
  polygon: {
    id: "polygon",
    name: "Polygon",
    chainId: 137,
    usdcContract: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
    // Native USDC + bridged USDC.e
    acceptedContracts: [
      "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
      "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    ],
    decimals: 6,
    explorerTxUrlPrefix: "https://polygonscan.com/tx/",
    rpcUrls: [
      "https://polygon-bor-rpc.publicnode.com",
      "https://polygon-rpc.com",
      "https://1rpc.io/matic",
    ],
  },
};

export function isPlanCode(raw: unknown): raw is PlanCode {
  return raw === "kohai_30" || raw === "kohai_90" || raw === "shinobi_30";
}

export function isPaymentMethod(raw: unknown): raw is PaymentMethod {
  return raw === "card" || raw === "crypto";
}

export function isPaymentNetwork(raw: unknown): raw is PaymentNetwork {
  return raw === "polygon" || raw === "base";
}

export function getPaymentPlan(code: PlanCode): PaymentPlanDef {
  return PAYMENT_PLANS[code];
}
