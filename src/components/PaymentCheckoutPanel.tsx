"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import NumberFlow from "@number-flow/react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  Wallet,
} from "lucide-react";
import {
  fetchWithAppwriteAuth,
  isAppwriteConfigured,
} from "@/lib/appwrite/client";
import {
  playPaymentErrorTone,
  playPaymentSuccessChime,
  playPaymentTap,
  unlockPaymentAudio,
} from "@/lib/audio/paymentSounds";
import type { UserTierSnapshot } from "@/lib/tiers/config";
import {
  PAYMENT_PLANS,
  USDC_NETWORKS,
} from "@/lib/payments/config";
import type {
  PaymentMethod,
  PaymentNetwork,
  PlanCode,
} from "@/lib/payments/config";

interface PaymentCheckoutPanelProps {
  tier: "kohai" | "shinobi";
  onBack: () => void;
  onSuccess: (snapshot: UserTierSnapshot) => void;
  backLabel?: string;
}

interface CryptoSession {
  orderId: string;
  planCode: PlanCode;
  network: PaymentNetwork;
  expectedUsd: number;
  walletAddress: string;
}

interface CardSession {
  orderId: string;
  planCode: PlanCode;
  expectedUsd: number;
  checkoutUrl: string;
  popupBlocked: boolean;
}

function truncateAddress(addr: string): string {
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

export function PaymentCheckoutPanel({
  tier,
  onBack,
  onSuccess,
  backLabel = "Plans",
}: PaymentCheckoutPanelProps) {
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [planCode, setPlanCode] = useState<PlanCode>(() =>
    tier === "shinobi" ? "shinobi_30" : "kohai_90"
  );
  const [network, setNetwork] = useState<PaymentNetwork>("base");

  // Keep planCode in sync if parent tier changes
  useEffect(() => {
    setPlanCode(
      tier === "shinobi" ? "shinobi_30" : method === "card" ? "kohai_90" : "kohai_30"
    );
  }, [tier]); // eslint-disable-line react-hooks/exhaustive-deps

  const [cardSession, setCardSession] = useState<CardSession | null>(null);
  const [cardLoading, setCardLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardTerminalError, setCardTerminalError] = useState<string | null>(null);
  const [cardShakeKey, setCardShakeKey] = useState(0);

  const [cryptoSession, setCryptoSession] = useState<CryptoSession | null>(null);
  const [cryptoLoading, setCryptoLoading] = useState(false);
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [txHash, setTxHash] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyShakeKey, setVerifyShakeKey] = useState(0);

  const [copiedField, setCopiedField] = useState<"wallet" | "amount" | null>(null);
  const [paidSnapshot, setPaidSnapshot] = useState<UserTierSnapshot | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const pollingInFlightRef = useRef(false);
  const handledPaidRef = useRef(false);

  const activePlan = PAYMENT_PLANS[planCode];
  const networkCfg = USDC_NETWORKS[network];

  const handleMethodChange = (next: PaymentMethod) => {
    playPaymentTap();
    setMethod(next);
    setCardError(null);
    setCardTerminalError(null);
    setCryptoError(null);
    setVerifyError(null);
    if (tier === "kohai" && next === "card" && planCode === "kohai_30") {
      setPlanCode("kohai_90");
    }
  };

  const handlePlanChange = (next: PlanCode) => {
    playPaymentTap();
    setPlanCode(next);
    setCardSession(null);
    setCardError(null);
    setCardTerminalError(null);
    setCryptoSession(null);
    setCryptoError(null);
    setVerifyError(null);
  };

  const resetCardCheckout = () => {
    playPaymentTap();
    setCardSession(null);
    setCardError(null);
    setCardTerminalError(null);
  };

  const triggerCardError = useCallback((message: string, terminal = false) => {
    playPaymentErrorTone();
    setCardShakeKey((k) => k + 1);
    if (terminal) {
      setCardTerminalError(message);
      setCardSession(null);
    } else {
      setCardError(message);
    }
  }, []);

  const copyText = async (text: string, field: "wallet" | "amount") => {
    playPaymentTap();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const finalizePaid = useCallback(
    (snapshot: UserTierSnapshot) => {
      if (handledPaidRef.current) return;
      handledPaidRef.current = true;
      playPaymentSuccessChime();
      setCardSession(null);
      setPaidSnapshot(snapshot);
      onSuccess(snapshot);
    },
    [onSuccess]
  );

  // Poll card payment status
  const pollCardStatus = useCallback(
    async (orderId: string, manual = false) => {
      if (pollingInFlightRef.current || handledPaidRef.current) return;
      pollingInFlightRef.current = true;
      if (manual) setCheckingStatus(true);

      try {
        const res = await fetchWithAppwriteAuth(
          `/api/payments/status?orderId=${encodeURIComponent(orderId)}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          tierSnapshot?: UserTierSnapshot | null;
          error?: string;
        };

        if (!res.ok) {
          if (manual) {
            triggerCardError(data.error || "Could not check payment status.");
          }
          return;
        }

        if (data.status === "paid" && data.tierSnapshot) {
          finalizePaid(data.tierSnapshot);
          return;
        }

        if (data.status === "expired") {
          triggerCardError(
            "This checkout session expired. Please try again to start a new payment.",
            true
          );
        }
      } catch {
        if (manual) {
          triggerCardError("Could not check status right now.");
        }
      } finally {
        pollingInFlightRef.current = false;
        if (manual) setCheckingStatus(false);
      }
    },
    [finalizePaid, triggerCardError]
  );

  // Automatic 3-second polling + immediate check on tab focus / visibilitychange
  useEffect(() => {
    const orderId = cardSession?.orderId;
    if (!orderId || paidSnapshot || cardTerminalError) return;

    const intervalId = window.setInterval(() => {
      void pollCardStatus(orderId, false);
    }, 3000);

    const handleFocus = () => {
      void pollCardStatus(orderId, false);
    };
    const handleVisibility = () => {
      if (!document.hidden) {
        void pollCardStatus(orderId, false);
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [cardSession?.orderId, paidSnapshot, cardTerminalError, pollCardStatus]);

  // Initialize a direct crypto order whenever the crypto tab is open
  const initCryptoOrder = useCallback(
    async (targetPlan: PlanCode, targetNetwork: PaymentNetwork) => {
      if (!isAppwriteConfigured()) {
        setCryptoError("Payments are unavailable right now.");
        return;
      }
      setCryptoLoading(true);
      setCryptoError(null);
      setVerifyError(null);
      setNeedsSignIn(false);

      try {
        const res = await fetchWithAppwriteAuth("/api/payments/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planCode: targetPlan,
            method: "crypto",
            network: targetNetwork,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          orderId?: string;
          walletAddress?: string;
          expectedUsd?: number;
          error?: string;
        };

        if (res.status === 401) {
          setNeedsSignIn(true);
          setCryptoSession(null);
          setCryptoError("Sign in to your Norys account to complete checkout.");
          return;
        }

        if (!res.ok || !data.orderId || !data.walletAddress) {
          setCryptoSession(null);
          setCryptoError(data.error || "Could not prepare USDC payment.");
          return;
        }

        setCryptoSession({
          orderId: data.orderId,
          planCode: targetPlan,
          network: targetNetwork,
          expectedUsd: data.expectedUsd ?? PAYMENT_PLANS[targetPlan].expectedUsd,
          walletAddress: data.walletAddress,
        });
      } catch {
        setCryptoError("Network error while creating payment order.");
      } finally {
        setCryptoLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (method !== "crypto" || paidSnapshot) return;
    if (
      cryptoSession &&
      cryptoSession.planCode === planCode &&
      cryptoSession.network === network
    ) {
      return;
    }
    void initCryptoOrder(planCode, network);
  }, [method, planCode, network, cryptoSession, paidSnapshot, initCryptoOrder]);

  // Generate QR code locally when wallet address is ready
  useEffect(() => {
    if (!cryptoSession?.walletAddress) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(cryptoSession.walletAddress, {
      margin: 1,
      width: 240,
      color: { dark: "#0A0A0A", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [cryptoSession?.walletAddress]);

  const handleCardCheckout = async () => {
    // Unlock Web Audio synchronously inside user gesture so async polling chime can play
    unlockPaymentAudio();
    playPaymentTap();

    handledPaidRef.current = false;
    setCardLoading(true);
    setCardError(null);
    setCardTerminalError(null);
    setNeedsSignIn(false);

    try {
      const res = await fetchWithAppwriteAuth("/api/payments/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode,
          method: "card",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        orderId?: string;
        expectedUsd?: number;
        checkoutUrl?: string;
        error?: string;
      };

      if (res.status === 401) {
        setNeedsSignIn(true);
        triggerCardError(
          "Sign in to your Norys account to continue with card checkout."
        );
        return;
      }

      if (!res.ok || !data.orderId || !data.checkoutUrl) {
        triggerCardError(data.error || "Card checkout is currently unavailable.");
        return;
      }

      // Single-tab rule: NEVER navigate the current Norys tab.
      // Open ONLY a new tab; if blocked, show a clickable manual link inside the panel.
      const win = window.open(
        data.checkoutUrl,
        "_blank",
        "noopener,noreferrer"
      );

      setCardSession({
        orderId: data.orderId,
        planCode,
        expectedUsd: data.expectedUsd ?? activePlan.expectedUsd,
        checkoutUrl: data.checkoutUrl,
        popupBlocked: win === null,
      });
    } catch {
      triggerCardError("Could not reach the payment gateway. Please try again.");
    } finally {
      setCardLoading(false);
    }
  };

  const handleVerifyCrypto = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockPaymentAudio();
    playPaymentTap();

    if (!cryptoSession?.orderId) return;
    const cleaned = txHash.trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(cleaned)) {
      playPaymentErrorTone();
      setVerifyShakeKey((k) => k + 1);
      setVerifyError(
        "Paste a valid transaction hash (0x followed by 64 hex characters)."
      );
      return;
    }

    handledPaidRef.current = false;
    setVerifying(true);
    setVerifyError(null);

    try {
      const res = await fetchWithAppwriteAuth("/api/payments/verify-crypto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: cryptoSession.orderId,
          network,
          txHash: cleaned,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        tierSnapshot?: UserTierSnapshot;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.tierSnapshot) {
        playPaymentErrorTone();
        setVerifyShakeKey((k) => k + 1);
        setVerifyError(data.error || "Could not verify transaction yet.");
        return;
      }

      finalizePaid(data.tierSnapshot);
    } catch {
      playPaymentErrorTone();
      setVerifyShakeKey((k) => k + 1);
      setVerifyError("Network error while verifying transaction.");
    } finally {
      setVerifying(false);
    }
  };

  if (paidSnapshot) {
    return (
      <div className="space-y-6 py-6 text-center ios-card-rise">
        <div className="mx-auto w-16 h-16 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 flex items-center justify-center ios-pay-circle-pop">
          <svg
            viewBox="0 0 28 28"
            className="w-8 h-8 text-[#30D158]"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6.5 14.5L11.8 19.8L21.5 8.8"
              stroke="currentColor"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="ios-pay-check-draw"
            />
          </svg>
        </div>
        <div className="space-y-1.5">
          <h3 className="text-[22px] font-semibold tracking-[-0.02em] text-white">
            {paidSnapshot.label} is active
          </h3>
          <p className="text-[14px] text-[#8E8E93]">
            Payment confirmed and your account has been upgraded.
          </p>
        </div>
        <Link
          href="/chat"
          className="ios-press h-[48px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[15px] font-semibold inline-flex items-center justify-center"
        >
          Start chatting
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5 ios-card-rise">
      {/* Top Row: Back + Active Total */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            playPaymentTap();
            onBack();
          }}
          className="ios-press h-9 px-3 -ml-3 rounded-full text-[13px] font-medium text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{backLabel}</span>
        </button>

        <div className="text-right tabular-nums">
          <div className="text-[11.5px] text-[#8E8E93]">{activePlan.label}</div>
          <div className="text-[20px] font-semibold tracking-[-0.03em] text-white leading-tight">
            <NumberFlow
              value={activePlan.expectedUsd}
              format={{ style: "currency", currency: "USD", minimumFractionDigits: 2 }}
            />
          </div>
        </div>
      </div>

      {/* Method Segmented Control */}
      <div
        role="tablist"
        aria-label="Payment method"
        className="grid grid-cols-2 p-1 rounded-[12px] bg-[#1C1C1E] border border-white/[0.08]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={method === "card"}
          onClick={() => handleMethodChange("card")}
          className={`ios-press h-9 rounded-[9px] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            method === "card"
              ? "bg-[#2C2C2E] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              : "text-[#8E8E93] hover:text-[#EBEBF5]"
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Card / Apple Pay</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={method === "crypto"}
          onClick={() => handleMethodChange("crypto")}
          className={`ios-press h-9 rounded-[9px] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            method === "crypto"
              ? "bg-[#2C2C2E] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              : "text-[#8E8E93] hover:text-[#EBEBF5]"
          }`}
        >
          <Wallet className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Direct Crypto (USDC)</span>
        </button>
      </div>

      {/* Kohai Pass Duration Selector (3-Month highlighted for card) */}
      {tier === "kohai" && !cardSession && !cardTerminalError && (
        <div className="grid grid-cols-2 gap-2.5">
          {(["kohai_30", "kohai_90"] as const).map((code) => {
            const p = PAYMENT_PLANS[code];
            const selected = planCode === code;
            const highlightCard = method === "card" && code === "kohai_90";
            return (
              <button
                key={code}
                type="button"
                onClick={() => handlePlanChange(code)}
                aria-pressed={selected}
                className={`ios-press relative rounded-[14px] border p-3.5 text-left transition-colors ${
                  selected
                    ? "bg-[#242427] border-white/[0.3]"
                    : "bg-[#161618] border-white/[0.08] hover:border-white/[0.16]"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[13px] font-semibold text-white">
                    {p.shortLabel}
                  </span>
                  {highlightCard && (
                    <span className="text-[10.5px] font-medium text-[#C8DCFF]">
                      Best for card
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[17px] font-semibold text-white">
                    ${p.expectedUsd.toFixed(2)}
                  </span>
                  <span className="text-[11.5px] text-[#636366] line-through">
                    ${p.regularUsd.toFixed(2)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: Card / Apple Pay / Google Pay */}
      {method === "card" && (
        <div className="space-y-4">
          {cardTerminalError ? (
            <div
              key={`terminal-${cardShakeKey}`}
              className="ios-pay-shake rounded-[16px] border border-[#FF453A]/30 bg-[#FF453A]/[0.07] p-5 text-center space-y-4"
            >
              <div className="mx-auto w-12 h-12 rounded-full bg-[#FF453A]/15 border border-[#FF453A]/30 flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-[#FF6961]" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-[15px] font-semibold text-white">
                  Payment not completed
                </p>
                <p className="text-[12.5px] text-[#FF9F9A] leading-relaxed">
                  {cardTerminalError}
                </p>
              </div>
              <button
                type="button"
                onClick={resetCardCheckout}
                className="ios-press h-[44px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[14px] font-semibold"
              >
                Try again
              </button>
            </div>
          ) : cardSession ? (
            <div className="space-y-3">
              {/* Sleek Apple-style Waiting State */}
              <div className="rounded-[16px] border border-white/[0.1] bg-[#141416] p-5 text-center space-y-3">
                <div className="relative mx-auto w-12 h-12 flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="ios-pay-pulse-ring absolute inset-0 rounded-full border border-[#0A84FF]/60"
                  />
                  <span className="w-10 h-10 rounded-full bg-[#0A84FF]/15 border border-[#0A84FF]/35 flex items-center justify-center">
                    <Loader2
                      className="w-5 h-5 text-[#64D2FF] animate-spin"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-[15px] font-semibold text-white">
                    Waiting for payment...
                  </p>
                  <p className="text-[12.5px] text-[#8E8E93] leading-relaxed">
                    {cardSession.popupBlocked
                      ? "Your browser blocked the new tab. Tap below to open the payment page."
                      : "Complete checkout in the new tab. This screen unlocks automatically."}
                  </p>
                </div>
              </div>

              {cardError && (
                <div
                  key={`wait-err-${cardShakeKey}`}
                  role="alert"
                  className="ios-pay-shake rounded-[12px] bg-[#FF453A]/10 border border-[#FF453A]/25 px-3.5 py-2.5 text-[12.5px] text-[#FF8A80] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{cardError}</span>
                </div>
              )}

              <a
                href={cardSession.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  unlockPaymentAudio();
                  playPaymentTap();
                }}
                className={`ios-press h-[48px] w-full rounded-full text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 ${
                  cardSession.popupBlocked
                    ? "bg-[#F5F5F7] hover:bg-white text-[#0A0A0A]"
                    : "bg-[#1C1C1E] hover:bg-[#2C2C2E] border border-white/[0.1] text-white"
                }`}
              >
                <span>
                  {cardSession.popupBlocked
                    ? "Open payment page"
                    : "Reopen payment page"}
                </span>
                <ExternalLink className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    unlockPaymentAudio();
                    playPaymentTap();
                    void pollCardStatus(cardSession.orderId, true);
                  }}
                  disabled={checkingStatus}
                  className="ios-press flex-1 h-[40px] rounded-full bg-white/[0.05] hover:bg-white/[0.09] text-[#EBEBF5] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {checkingStatus ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Check now</span>
                </button>
                <button
                  type="button"
                  onClick={resetCardCheckout}
                  className="ios-press h-[40px] px-4 rounded-full text-[13px] font-medium text-[#8E8E93] hover:text-white hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-[14px] border border-white/[0.08] bg-[#141416] p-4 space-y-2">
                <p className="text-[13.5px] text-[#EBEBF5] leading-relaxed">
                  Pay securely with debit/credit card, Apple Pay, or Google Pay.
                  Checkout opens in a new tab while Norys waits for confirmation.
                </p>
                {tier === "kohai" && planCode === "kohai_30" && (
                  <p className="text-[12px] text-[#C8DCFF]">
                    Tip: Card processors often require a minimum charge. Switch to the{" "}
                    <button
                      type="button"
                      onClick={() => handlePlanChange("kohai_90")}
                      className="underline underline-offset-2 font-medium hover:text-white"
                    >
                      3-Month Pass ($10.99)
                    </button>{" "}
                    if checkout is declined.
                  </p>
                )}
              </div>

              {cardError && (
                <div
                  key={`card-err-${cardShakeKey}`}
                  role="alert"
                  className="ios-pay-shake rounded-[12px] bg-[#FF453A]/10 border border-[#FF453A]/25 px-3.5 py-2.5 text-[12.5px] text-[#FF8A80] flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{cardError}</span>
                  </span>
                  {needsSignIn && (
                    <Link
                      href="/chat"
                      className="text-white font-semibold underline underline-offset-2 shrink-0"
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCardCheckout()}
                disabled={cardLoading}
                className="ios-press h-[50px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[15px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {cardLoading && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {cardLoading
                    ? "Preparing checkout..."
                    : `Pay $${activePlan.expectedUsd.toFixed(2)} with Card`}
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Direct Crypto (USDC on Base / Polygon) */}
      {method === "crypto" && (
        <div className="space-y-4">
          {/* Network selector */}
          <div className="flex items-center gap-2">
            {(["base", "polygon"] as const).map((net) => {
              const selected = network === net;
              return (
                <button
                  key={net}
                  type="button"
                  onClick={() => {
                    playPaymentTap();
                    setNetwork(net);
                    setVerifyError(null);
                  }}
                  aria-pressed={selected}
                  className={`ios-press flex-1 h-9 rounded-full border text-[13px] font-medium transition-colors ${
                    selected
                      ? "bg-[#F5F5F7] text-[#0A0A0A] border-[#F5F5F7]"
                      : "bg-[#161618] text-[#AEAEB2] border-white/[0.1] hover:text-white"
                  }`}
                >
                  {USDC_NETWORKS[net].name} (USDC)
                </button>
              );
            })}
          </div>

          {cryptoLoading ? (
            <div className="h-[140px] rounded-[16px] border border-white/[0.08] bg-[#141416] flex items-center justify-center gap-2 text-[13px] text-[#8E8E93]">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Preparing payment details...</span>
            </div>
          ) : cryptoError ? (
            <div
              role="alert"
              className="rounded-[14px] bg-[#FF453A]/10 border border-[#FF453A]/25 px-4 py-3.5 text-[13px] text-[#FF8A80] flex items-center justify-between gap-3"
            >
              <span>{cryptoError}</span>
              {needsSignIn ? (
                <Link
                  href="/chat"
                  className="text-white font-semibold underline underline-offset-2 shrink-0"
                >
                  Sign in
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void initCryptoOrder(planCode, network)}
                  className="text-white font-medium underline underline-offset-2 shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          ) : cryptoSession ? (
            <>
              <div className="rounded-[16px] border border-white/[0.08] bg-[#141416] p-4 flex flex-col sm:flex-row items-center gap-4">
                {/* QR Code */}
                <div className="w-[116px] h-[116px] rounded-[12px] bg-white p-1.5 shrink-0 flex items-center justify-center">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt={`${networkCfg.name} USDC wallet QR code`}
                      className="w-full h-full object-contain rounded-[6px]"
                    />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-black/40" aria-hidden="true" />
                  )}
                </div>

                {/* Copyable details */}
                <div className="w-full min-w-0 space-y-2.5">
                  <div className="space-y-1">
                    <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E93]">
                      Send exactly ({networkCfg.name})
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          cryptoSession.expectedUsd.toFixed(2),
                          "amount"
                        )
                      }
                      className="ios-press w-full h-9 px-3 rounded-[10px] bg-black/50 border border-white/[0.08] hover:border-white/[0.18] flex items-center justify-between gap-2 text-[13.5px] font-semibold text-white tabular-nums"
                    >
                      <span>{cryptoSession.expectedUsd.toFixed(2)} USDC</span>
                      {copiedField === "amount" ? (
                        <Check className="w-3.5 h-3.5 text-[#30D158]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#8E8E93]" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E93]">
                      Wallet address
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(cryptoSession.walletAddress, "wallet")
                      }
                      title={cryptoSession.walletAddress}
                      className="ios-press w-full h-9 px-3 rounded-[10px] bg-black/50 border border-white/[0.08] hover:border-white/[0.18] flex items-center justify-between gap-2 text-[12.5px] font-mono text-[#EBEBF5]"
                    >
                      <span className="truncate">
                        {truncateAddress(cryptoSession.walletAddress)}
                      </span>
                      {copiedField === "wallet" ? (
                        <Check className="w-3.5 h-3.5 text-[#30D158] shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Verify txHash form */}
              <form onSubmit={handleVerifyCrypto} className="space-y-2.5">
                <label
                  htmlFor="payment-tx-hash"
                  className="block text-[12px] text-[#8E8E93]"
                >
                  Paste your transaction hash after sending USDC on {networkCfg.name}
                </label>
                <input
                  id="payment-tx-hash"
                  type="text"
                  value={txHash}
                  onChange={(e) => {
                    setTxHash(e.target.value);
                    if (verifyError) setVerifyError(null);
                  }}
                  placeholder="0x..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full h-11 px-3.5 rounded-[12px] bg-[#161618] border border-white/[0.1] focus:border-white/[0.3] focus:outline-none text-[13px] font-mono text-white placeholder:text-white/25"
                />

                {verifyError && (
                  <p
                    key={`verify-err-${verifyShakeKey}`}
                    role="alert"
                    className="ios-pay-shake text-[12px] text-[#FF8A80] flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{verifyError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={verifying || !txHash.trim()}
                  className="ios-press h-[48px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {verifying && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>{verifying ? "Verifying on-chain..." : "Verify payment"}</span>
                </button>
              </form>
            </>
          ) : null}
        </div>
      )}

      {/* Single-line subtle footer */}
      <p className="text-[11.5px] text-[#8E8E93] text-center">
        {activePlan.durationDays === 90 ? "90-day pass" : "30-day pass"} · No
        auto-renewal · Paid directly in USDC or by card.
      </p>
    </div>
  );
}
