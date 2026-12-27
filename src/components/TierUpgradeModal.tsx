"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { Check, Lock, X } from "lucide-react";
import {
  SubscriptionTier,
  TIER_POLICIES,
  UNIFIED_PLAN_FEATURES,
  UserTierSnapshot,
} from "@/lib/tiers/config";

import { PaymentCheckoutPanel } from "@/components/PaymentCheckoutPanel";

interface TierUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  tierSnapshot: UserTierSnapshot | null;
  onTierUpdated?: (snapshot: UserTierSnapshot) => void;
}

interface PlanCardDef {
  id: SubscriptionTier;
  name: string;
  subtitle: string;
  price: number;
  regularPrice: number;
  priceSuffix: string;
  allowance: string;
}

const PLAN_CARDS: PlanCardDef[] = [
  {
    id: "free",
    name: TIER_POLICIES.free.label,
    subtitle: "Essential chat",
    price: TIER_POLICIES.free.introPriceUsd,
    regularPrice: TIER_POLICIES.free.regularPriceUsd,
    priceSuffix: "forever",
    allowance: "35 messages / day",
  },
  {
    id: "kohai",
    name: TIER_POLICIES.kohai.label,
    subtitle: "Story memory",
    price: TIER_POLICIES.kohai.introPriceUsd,
    regularPrice: TIER_POLICIES.kohai.regularPriceUsd,
    priceSuffix: "30-day pass",
    allowance: "100 messages / day",
  },
  {
    id: "shinobi",
    name: TIER_POLICIES.shinobi.label,
    subtitle: "Full studio",
    price: TIER_POLICIES.shinobi.introPriceUsd,
    regularPrice: TIER_POLICIES.shinobi.regularPriceUsd,
    priceSuffix: "30-day pass",
    allowance: "Unlimited messages",
  },
];

function formatExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function TierUpgradeModal({
  open,
  onClose,
  tierSnapshot,
  onTierUpdated,
}: TierUpgradeModalProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [step, setStep] = useState<"plans" | "checkout">("plans");
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentTier: SubscriptionTier = tierSnapshot?.tier ?? "free";
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionTier>(() =>
    currentTier === "free" ? "kohai" : "shinobi"
  );

  useEffect(() => {
    if (open) {
      setStep("plans");
      setSelectedPlan(currentTier === "free" ? "kohai" : "shinobi");
    }
  }, [open, currentTier]);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setRendered(false);
        setClosing(false);
        closeTimerRef.current = null;
      }, 210);
    }
  }, [open, rendered]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!rendered) return null;

  const expiryLabel = formatExpiryDate(tierSnapshot?.tierExpiresAt);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-plans-title"
      className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 ${
        closing ? "ios-backdrop-out pointer-events-none" : "ios-backdrop-in"
      }`}
      onClick={onClose}
    >
      <div
        className={`ios-glass-popover w-full sm:max-w-[780px] max-h-[92vh] sm:max-h-[86vh] flex flex-col rounded-t-[24px] sm:rounded-[20px] border border-white/[0.1] overflow-hidden ${
          closing ? "ios-sheet-out" : "ios-sheet-in"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grabber */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-white/20" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 sm:px-6 h-14 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2
              id="tier-plans-title"
              className="text-[16px] font-semibold tracking-[-0.015em] text-white"
            >
              {step === "checkout" ? "Checkout" : "Plans"}
            </h2>
            {expiryLabel && currentTier !== "free" && (
              <span className="text-[12px] text-[#8E8E93] truncate">
                Active through {expiryLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close plans"
            className="ios-press w-11 h-11 -mr-2.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        {step === "checkout" && selectedPlan !== "free" ? (
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 max-w-[520px] w-full mx-auto">
            <PaymentCheckoutPanel
              tier={selectedPlan}
              backLabel="Plans"
              onBack={() => setStep("plans")}
              onSuccess={(snapshot) => {
                onTierUpdated?.(snapshot);
              }}
            />
          </div>
        ) : (
        <>
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {PLAN_CARDS.map((plan, cardIdx) => {
              const isCurrent = currentTier === plan.id;
              const isSelected = selectedPlan === plan.id;

              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlan(plan.id)}
                  style={{ animationDelay: `${55 + cardIdx * 55}ms` }}
                  aria-pressed={isSelected}
                  className={`ios-card-rise relative rounded-[16px] border p-5 flex flex-col gap-4 text-left transition-[transform,opacity,background-color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]/70 ${
                    isSelected
                      ? "bg-[#242427] border-white/[0.32] opacity-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                      : "bg-[#18181A] border-white/[0.07] opacity-80 hover:opacity-100 hover:bg-[#1E1E21] hover:border-white/[0.14]"
                  }`}
                >
                  {/* Header row */}
                  <div className="space-y-0.5 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[16px] font-semibold tracking-[-0.015em] text-white">
                          {plan.name}
                        </span>
                        {isCurrent && (
                          <span
                            style={{ animationDelay: `${220 + cardIdx * 40}ms` }}
                            className="ios-check-pop inline-flex items-center gap-1.5 text-[11px] font-medium text-[#30D158] shrink-0"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#30D158]"
                              aria-hidden="true"
                            />
                            <span>Current</span>
                          </span>
                        )}
                      </div>

                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-[background-color,border-color,transform] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                          isSelected
                            ? "bg-[#F5F5F7] text-[#0A0A0A] border border-[#F5F5F7]"
                            : "bg-transparent border border-white/[0.22]"
                        }`}
                      >
                        {isSelected && (
                          <Check
                            className="ios-check-pop w-3 h-3"
                            strokeWidth={2.75}
                          />
                        )}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#8E8E93]">
                      {plan.subtitle}
                    </div>
                  </div>

                  {/* Hero price & allowance */}
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-[26px] font-semibold tracking-[-0.03em] text-white leading-none tabular-nums">
                        <NumberFlow
                          value={plan.price}
                          format={{
                            style: "currency",
                            currency: "USD",
                            minimumFractionDigits: plan.price === 0 ? 0 : 2,
                            maximumFractionDigits: 2,
                          }}
                        />
                      </span>
                      {plan.regularPrice > plan.price && (
                        <span className="text-[13px] text-[#636366] line-through tabular-nums">
                          ${plan.regularPrice.toFixed(2)}
                        </span>
                      )}
                      <span className="text-[12px] text-[#8E8E93]">
                        {plan.priceSuffix}
                      </span>
                    </div>
                    <div className="text-[12.5px] font-medium text-[#AEAEB2] tabular-nums">
                      {plan.allowance}
                    </div>
                  </div>

                  <div className="w-full border-t border-white/[0.07]" aria-hidden="true" />

                  {/* Unified single-line feature list */}
                  <ul className="space-y-2 flex-1">
                    {UNIFIED_PLAN_FEATURES.map((feat, featIdx) => {
                      const included = feat.includedIn[plan.id];
                      return (
                        <li
                          key={feat.label}
                          style={{
                            animationDelay: `${110 + cardIdx * 55 + featIdx * 22}ms`,
                          }}
                          className={`ios-feature-in flex items-center gap-2 text-[12.5px] leading-snug ${
                            included ? "text-[#EBEBF5]" : "text-[#636366]"
                          }`}
                        >
                          {included ? (
                            <Check
                              className="w-3.5 h-3.5 text-[#EBEBF5] shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : (
                            <Lock
                              className="w-3.5 h-3.5 text-[#636366] shrink-0"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          )}
                          <span className="whitespace-nowrap">{feat.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </button>
              );
            })}
          </div>
        </div>

        {/* Integrated Footer Strip */}
        <div
          style={{ animationDelay: "190ms" }}
          className="ios-footer-settle px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#141416]/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <div className="space-y-0.5">
            <div className="text-[13px] font-medium text-[#EBEBF5]">
              Launch month pricing · regularly $4.99 and $14.99
            </div>
            <div className="text-[11.5px] text-[#8E8E93] leading-relaxed">
              Daily limits reset at 00:00 UTC. Fair-use pacing applies to Shinobi.{" "}
              <Link
                href="/privacy#plans-and-fair-use"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#EBEBF5] hover:text-white underline underline-offset-2 decoration-white/25 hover:decoration-white/60 transition-colors whitespace-nowrap"
              >
                Learn more in our Privacy Policy
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="ios-press min-h-[44px] sm:min-h-[36px] px-4 rounded-[10px] bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[#EBEBF5] text-[13px] font-medium"
            >
              Done
            </button>
            {selectedPlan === "free" || selectedPlan === currentTier ? (
              <Link
                href={`/subscribe?plan=${selectedPlan}`}
                onClick={onClose}
                className="ios-press min-h-[44px] sm:min-h-[36px] px-5 rounded-[10px] bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[13px] font-semibold inline-flex items-center justify-center"
              >
                View details
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setStep("checkout")}
                className="ios-press min-h-[44px] sm:min-h-[36px] px-5 rounded-[10px] bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[13px] font-semibold inline-flex items-center justify-center"
              >
                Continue
              </button>
            )}
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
