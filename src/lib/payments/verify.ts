import crypto from "node:crypto";
import { USDC_NETWORKS } from "./config";
import type { PaymentNetwork } from "./config";

/** keccak256("Transfer(address,address,uint256)") */
export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;

export function isValidEvmAddress(addr: unknown): addr is string {
  return typeof addr === "string" && EVM_ADDRESS_RE.test(addr.trim());
}

export function isValidTxHash(hash: unknown): hash is string {
  return typeof hash === "string" && TX_HASH_RE.test(hash.trim());
}

export function normalizeTxHash(hash: string): string {
  return hash.trim().toLowerCase();
}

export function verifyCallbackSecret(
  provided: unknown,
  expected: unknown
): boolean {
  if (
    typeof provided !== "string" ||
    typeof expected !== "string" ||
    !provided ||
    !expected
  ) {
    return false;
  }
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  // Hash both to fixed 32-byte digests so timingSafeEqual never leaks length
  const providedDigest = crypto.createHash("sha256").update(providedBuf).digest();
  const expectedDigest = crypto.createHash("sha256").update(expectedBuf).digest();
  const digestsMatch = crypto.timingSafeEqual(providedDigest, expectedDigest);
  return digestsMatch && providedBuf.length === expectedBuf.length;
}

export function isCallbackAmountValid(
  paidAmount: number | null,
  expectedUsd: number,
  toleranceRatio = 0.05
): boolean {
  if (
    paidAmount === null ||
    !Number.isFinite(paidAmount) ||
    paidAmount <= 0 ||
    !Number.isFinite(expectedUsd) ||
    expectedUsd <= 0
  ) {
    return false;
  }
  const minAccepted = expectedUsd * (1 - toleranceRatio);
  return paidAmount + 1e-9 >= minAccepted;
}

export interface ParsedCallbackParams {
  orderId: string | null;
  secret: string | null;
  paidAmount: number | null;
  txHash: string | null;
}

function pickFirstString(
  sources: Array<Record<string, unknown> | null | undefined>,
  keys: readonly string[]
): string | null {
  for (const src of sources) {
    if (!src) continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
      if (typeof val === "number" && Number.isFinite(val)) {
        return String(val);
      }
    }
  }
  return null;
}

function pickFirstPositiveFloat(
  sources: Array<Record<string, unknown> | null | undefined>,
  keys: readonly string[]
): number | null {
  for (const src of sources) {
    if (!src) continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        return val;
      }
      if (typeof val === "string" && val.trim()) {
        const parsed = Number.parseFloat(val.trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed;
        }
      }
    }
  }
  return null;
}

export function parseCallbackParams(
  searchParams: URLSearchParams,
  body?: Record<string, unknown> | null
): ParsedCallbackParams {
  const queryObj: Record<string, unknown> = {};
  searchParams.forEach((value, key) => {
    if (!(key in queryObj)) {
      queryObj[key] = value;
    }
  });

  const sources = [body ?? null, queryObj];

  const orderId = pickFirstString(sources, ["orderId", "order", "order_id"]);
  const secret = pickFirstString(sources, ["secret", "token"]);
  const paidAmount = pickFirstPositiveFloat(sources, [
    "value_coin",
    "amount",
    "value_forwarded_coin",
    "paid_amount",
    "fiat_amount",
  ]);
  const rawTxHash = pickFirstString(sources, [
    "txid_out",
    "txid_in",
    "txHash",
    "tx_hash",
    "hash",
  ]);

  return {
    orderId,
    secret,
    paidAmount,
    txHash: rawTxHash ? rawTxHash.trim() : null,
  };
}

/**
 * Ensures a query parameter value is percent-encoded exactly once,
 * whether it arrived raw (e.g. +, /, =) or already encoded (e.g. %2B, %2F, %3D).
 */
export function encodeSingleUrlParam(value: string): string {
  const trimmed = value.trim();
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    decoded = trimmed;
  }
  return encodeURIComponent(decoded);
}

export function buildCardGatewayUrls(params: {
  apiBaseUrl: string;
  checkoutBaseUrl: string;
  merchantWallet: string;
  callbackUrl: string;
  addressIn?: string;
  expectedUsd: number;
  email?: string | null;
}): { walletEndpoint: string; checkoutUrl: string | null } {
  const apiBase = params.apiBaseUrl.trim().replace(/\/+$/, "");
  const checkoutBase = params.checkoutBaseUrl.trim().replace(/\/+$/, "");
  const walletEndpoint = `${apiBase}/control/wallet.php?address=${encodeURIComponent(
    params.merchantWallet.trim()
  )}&callback=${encodeURIComponent(params.callbackUrl)}`;

  if (!params.addressIn || !params.addressIn.trim()) {
    return { walletEndpoint, checkoutUrl: null };
  }

  let checkoutHost = "pay.card2crypto.org";
  try {
    checkoutHost = new URL(checkoutBase).hostname;
  } catch {
    // Keep default hostname
  }

  const safeEmail =
    typeof params.email === "string" && params.email.trim().includes("@")
      ? params.email.trim()
      : "checkout@norys.lol";

  const checkoutUrl = `${checkoutBase}/pay.php?address=${encodeSingleUrlParam(
    params.addressIn
  )}&amount=${params.expectedUsd.toFixed(2)}&email=${encodeURIComponent(
    safeEmail
  )}&currency=USD&domain=${encodeURIComponent(checkoutHost)}`;

  return { walletEndpoint, checkoutUrl };
}

export interface EvmReceiptLog {
  address?: string;
  topics?: string[];
  data?: string;
}

export interface EvmTransactionReceipt {
  status?: string | null;
  transactionHash?: string | null;
  logs?: EvmReceiptLog[] | null;
}

export type UsdcVerificationResult =
  | {
      ok: true;
      receivedUnits: bigint;
      receivedUsd: number;
      minRequiredUnits: bigint;
    }
  | {
      ok: false;
      code:
        | "TX_PENDING"
        | "TX_FAILED"
        | "NO_USDC_TRANSFER"
        | "UNDERPAID"
        | "INVALID_MERCHANT_ADDRESS";
      error: string;
      receivedUnits?: bigint;
      minRequiredUnits?: bigint;
    };

function parseTopicAddress(topic: string | undefined): string | null {
  if (typeof topic !== "string") return null;
  const cleaned = topic.trim().toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(cleaned)) return null;
  return `0x${cleaned.slice(-40)}`;
}

function parseHexUint256(data: string | undefined): bigint | null {
  if (typeof data !== "string") return null;
  const cleaned = data.trim().toLowerCase();
  if (!/^0x[a-f0-9]+$/.test(cleaned)) return null;
  try {
    return BigInt(cleaned);
  } catch {
    return null;
  }
}

export function verifyUsdcTransferReceipt(params: {
  receipt: EvmTransactionReceipt | null | undefined;
  network: PaymentNetwork;
  merchantAddress: string;
  expectedUsd: number;
  toleranceRatio?: number;
}): UsdcVerificationResult {
  const { receipt, network, merchantAddress, expectedUsd, toleranceRatio = 0.02 } =
    params;

  if (!isValidEvmAddress(merchantAddress)) {
    return {
      ok: false,
      code: "INVALID_MERCHANT_ADDRESS",
      error: "Merchant wallet address is misconfigured.",
    };
  }

  if (!receipt) {
    return {
      ok: false,
      code: "TX_PENDING",
      error: "Transaction not confirmed yet. Wait a few seconds and try again.",
    };
  }

  const normalizedStatus =
    typeof receipt.status === "string" ? receipt.status.trim().toLowerCase() : "";
  if (normalizedStatus !== "0x1" && normalizedStatus !== "0x01") {
    return {
      ok: false,
      code: "TX_FAILED",
      error: "Transaction reverted or failed on-chain.",
    };
  }

  const netCfg = USDC_NETWORKS[network];
  const accepted = new Set(netCfg.acceptedContracts.map((c) => c.toLowerCase()));
  const targetRecipient = merchantAddress.trim().toLowerCase();
  const logs = Array.isArray(receipt.logs) ? receipt.logs : [];

  let receivedUnits = 0n;
  let matchedTransfer = false;

  for (const log of logs) {
    const logAddr =
      typeof log?.address === "string" ? log.address.trim().toLowerCase() : "";
    if (!accepted.has(logAddr)) continue;

    const topics = Array.isArray(log?.topics) ? log.topics : [];
    if (topics.length < 3) continue;

    const topic0 =
      typeof topics[0] === "string" ? topics[0].trim().toLowerCase() : "";
    if (topic0 !== ERC20_TRANSFER_TOPIC) continue;

    const recipient = parseTopicAddress(topics[2]);
    if (recipient !== targetRecipient) continue;

    const value = parseHexUint256(log?.data);
    if (value === null || value <= 0n) continue;

    receivedUnits += value;
    matchedTransfer = true;
  }

  const scale = 10 ** netCfg.decimals;
  const minRequiredUnits = BigInt(
    Math.floor(expectedUsd * (1 - toleranceRatio) * scale)
  );

  if (!matchedTransfer) {
    return {
      ok: false,
      code: "NO_USDC_TRANSFER",
      error: `No ${netCfg.name} USDC transfer to the Norys wallet was found in this transaction.`,
      receivedUnits: 0n,
      minRequiredUnits,
    };
  }

  if (receivedUnits < minRequiredUnits) {
    const receivedUsd = Number(receivedUnits) / scale;
    return {
      ok: false,
      code: "UNDERPAID",
      error: `Received ${receivedUsd.toFixed(2)} USDC, which is below the required $${expectedUsd.toFixed(2)}.`,
      receivedUnits,
      minRequiredUnits,
    };
  }

  return {
    ok: true,
    receivedUnits,
    receivedUsd: Number(receivedUnits) / scale,
    minRequiredUnits,
  };
}
