"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Check, Lock } from "lucide-react";
import {
  fetchWithAppwriteAuth,
  isAppwriteConfigured,
} from "@/lib/appwrite/client";
import {
  SubscriptionTier,
  TIER_POLICIES,
  UNIFIED_PLAN_FEATURES,
  UserTierSnapshot,
} from "@/lib/tiers/config";
import { NorysPricingSwitch } from "@/components/NorysPricingSwitch";
import { PaymentCheckoutPanel } from "@/components/PaymentCheckoutPanel";
import { ORBIT_FONTS } from "@/components/ui/orbit-fonts";

interface SubscribePlanDef {
  id: SubscriptionTier;
  name: string;
  subtitle: string;
  headlineLead: string;
  headlineEm: string;
  sceneImage: string;
  scenePosition: string;
  price: number;
  regularPrice: number;
  suffix: string;
  dailyCount: number | null;
  memoryLabel: string;
  replyLabel: string;
  introBadge: string | null;
}

const SUBSCRIBE_PLANS: readonly SubscribePlanDef[] = [
  {
    id: "free",
    name: TIER_POLICIES.free.label,
    subtitle: "Essential chat",
    headlineLead: "Begin the story,",
    headlineEm: "no strings attached.",
    sceneImage: "/images/norys_corner_booth_1797690574390.jpg",
    scenePosition: "center 58%",
    price: TIER_POLICIES.free.introPriceUsd,
    regularPrice: TIER_POLICIES.free.regularPriceUsd,
    suffix: "forever",
    dailyCount: 35,
    memoryLabel: "Standard",
    replyLabel: "Short",
    introBadge: null,
  },
  {
    id: "kohai",
    name: TIER_POLICIES.kohai.label,
    subtitle: "Story memory",
    headlineLead: "Memories that stay",
    headlineEm: "past tonight.",
    sceneImage: "/images/norys_rain_balcony_1797690575305.jpg",
    scenePosition: "center 72%",
    price: TIER_POLICIES.kohai.introPriceUsd,
    regularPrice: TIER_POLICIES.kohai.regularPriceUsd,
    suffix: "30-day pass",
    dailyCount: 100,
    memoryLabel: "Extended",
    replyLabel: "Medium",
    introBadge: "Launch offer",
  },
  {
    id: "shinobi",
    name: TIER_POLICIES.shinobi.label,
    subtitle: "Full studio",
    headlineLead: "Every word,",
    headlineEm: "no ceiling.",
    sceneImage: "/images/norys_midnight_kyoto_plate_1797695332808.jpg",
    scenePosition: "center 52%",
    price: TIER_POLICIES.shinobi.introPriceUsd,
    regularPrice: TIER_POLICIES.shinobi.regularPriceUsd,
    suffix: "30-day pass",
    dailyCount: null,
    memoryLabel: "Highest",
    replyLabel: "Short–Full",
    introBadge: "Launch offer",
  },
];

const SWITCH_OPTIONS = [
  { value: "free", label: "Free" },
  { value: "kohai", label: "Kohai" },
  { value: "shinobi", label: "Shinobi" },
] as const;

const APPLE_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

function parsePlanParam(raw: string | null): SubscriptionTier {
  if (raw === "free" || raw === "kohai" || raw === "shinobi") return raw;
  return "kohai";
}

function RollingWord({
  value,
  reduced,
  className = "",
}: {
  value: string;
  reduced: boolean | null;
  className?: string;
}) {
  if (reduced) {
    return <span className={className}>{value}</span>;
  }

  return (
    <span className="relative inline-flex overflow-hidden align-baseline">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: 12, opacity: 0, filter: "blur(3px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          exit={{ y: -12, opacity: 0, filter: "blur(3px)" }}
          transition={{ duration: 0.28, ease: APPLE_EASE }}
          className={`inline-block ${className}`}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function SubscribeView() {
  const searchParams = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [selectedPlan, setSelectedPlan] = useState<SubscriptionTier>(() =>
    parsePlanParam(searchParams.get("plan"))
  );
  const [tierSnapshot, setTierSnapshot] = useState<UserTierSnapshot | null>(
    null
  );
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    const param = searchParams.get("plan");
    if (param === "free" || param === "kohai" || param === "shinobi") {
      setSelectedPlan(param);
    }
  }, [searchParams]);

  useEffect(() => {
    setCheckoutOpen(false);
  }, [selectedPlan]);

  useEffect(() => {
    if (!isAppwriteConfigured()) return;
    let cancelled = false;
    void fetchWithAppwriteAuth("/api/account/tier", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as UserTierSnapshot;
        if (!cancelled) setTierSnapshot(data);
      })
      .catch(() => {
        // Signed-out or transient error: keep silent guest view
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const plan =
    SUBSCRIBE_PLANS.find((p) => p.id === selectedPlan) ?? SUBSCRIBE_PLANS[1];
  const isCurrentPlan = tierSnapshot?.tier === plan.id;
  const totalFeatures = UNIFIED_PLAN_FEATURES.length;
  const unlockedCount = UNIFIED_PLAN_FEATURES.filter(
    (f) => f.includedIn[selectedPlan]
  ).length;
  const completionRatio = unlockedCount / Math.max(1, totalFeatures);

  return (
    <main className="min-h-[100svh] bg-black text-[#F5F5F7] norys-ios-app selection:bg-white/20 selection:text-white grid grid-cols-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(440px,0.88fr)]">
      <style>{ORBIT_FONTS}</style>

      {/* LEFT: Cinematic Norys Scene + Editorial Manifesto */}
      <aside className="relative isolate flex flex-col justify-between min-h-[260px] lg:min-h-[100svh] px-6 sm:px-10 lg:px-12 py-7 sm:py-10 overflow-hidden bg-[#05060A]">
        {/* Crossfading full-bleed photographic scenes per plan */}
        {SUBSCRIBE_PLANS.map((scene) => {
          const active = scene.id === selectedPlan;
          return (
            <div
              key={scene.id}
              aria-hidden="true"
              style={{
                backgroundImage: `url("${scene.sceneImage}")`,
                backgroundPosition: scene.scenePosition,
                opacity: active ? 1 : 0,
                transform:
                  prefersReducedMotion || active ? "scale(1)" : "scale(1.045)",
              }}
              className="pointer-events-none absolute inset-0 -z-20 bg-cover bg-no-repeat transition-[opacity,transform] duration-[720ms] ease-[cubic-bezier(0.32,0.72,0,1)] will-change-[opacity,transform]"
            />
          );
        })}

        {/* Atmospheric editorial vignettes blending seamlessly into #000 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.12) 55%, #000000 100%), linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.22) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0.92) 100%)",
          }}
        />

        {/* Top Bar inside scene */}
        <div className="flex items-center justify-between gap-4 ios-view-in">
          <Link
            href="/"
            className="text-[26px] font-medium leading-none tracking-[-0.03em] text-[#F5F5F7] hover:opacity-80 transition-opacity"
            style={{
              fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
            }}
          >
            Norys
          </Link>

          <Link
            href="/chat"
            className="ios-press lg:hidden h-9 px-3.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/[0.14] text-[13px] font-medium text-[#F5F5F7] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Chat</span>
          </Link>
        </div>

        {/* Center-Left Editorial Display Headline */}
        <div className="my-10 lg:my-0 lg:mt-16 max-w-[460px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={plan.id}
              initial={
                prefersReducedMotion
                  ? false
                  : { opacity: 0, y: 14, filter: "blur(4px)" }
              }
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={
                prefersReducedMotion
                  ? undefined
                  : { opacity: 0, y: -12, filter: "blur(4px)" }
              }
              transition={{ duration: 0.36, ease: APPLE_EASE }}
              className="text-[36px] sm:text-[48px] lg:text-[58px] font-medium leading-[1.04] tracking-[-0.03em] text-[#F5F5F7] text-balance"
              style={{
                fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
              }}
            >
              {plan.headlineLead}{" "}
              <em className="italic font-normal text-[#C8DCFF]">
                {plan.headlineEm}
              </em>
            </motion.h1>
          </AnimatePresence>
        </div>

        {/* Bottom-Left Borderless Editorial Checklist (Desktop) */}
        <div className="hidden lg:block max-w-[460px] space-y-5 pt-8">
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[12.5px] font-medium text-white/60">
                What&apos;s included
              </span>
              <span className="text-[12.5px] text-white/55 tabular-nums inline-flex items-baseline gap-1">
                <span className="text-white font-semibold">
                  <NumberFlow value={unlockedCount} />
                </span>
                <span>/ {totalFeatures}</span>
              </span>
            </div>

            <div className="h-[1.5px] w-full rounded-full bg-white/[0.14] overflow-hidden">
              <div
                style={{ transform: `scaleX(${completionRatio})` }}
                className="h-full w-full origin-left rounded-full bg-[#F5F5F7] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
              />
            </div>
          </div>

          <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5">
            {UNIFIED_PLAN_FEATURES.map((feat, idx) => {
              const included = feat.includedIn[selectedPlan];
              const delayMs = prefersReducedMotion ? 0 : idx * 22;
              return (
                <li
                  key={feat.label}
                  style={{ transitionDelay: `${delayMs}ms` }}
                  className={`flex items-center gap-2.5 text-[13.5px] leading-snug transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    included ? "text-[#F5F5F7]" : "text-white/32"
                  }`}
                >
                  {included ? (
                    <Check
                      key={`${feat.label}-check`}
                      style={{ animationDelay: `${delayMs}ms` }}
                      className="ios-check-pop w-3.5 h-3.5 text-[#C8DCFF] shrink-0"
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                  ) : (
                    <Lock
                      key={`${feat.label}-lock`}
                      className="w-3 h-3 text-white/28 shrink-0"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{feat.label}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* RIGHT: Pure #000 Apple Instrument Panel (Zero Nested Grey Boxes) */}
      <section className="relative z-10 flex flex-col justify-between bg-black -mt-6 lg:mt-0 rounded-t-[28px] lg:rounded-none px-6 sm:px-10 lg:px-14 py-8 sm:py-10">
        {/* Desktop Top-Right Back Link */}
        <div className="hidden lg:flex justify-end ios-view-in">
          <Link
            href="/chat"
            className="ios-press h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[13px] font-medium text-[#EBEBF5] inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Chat</span>
          </Link>
        </div>

        {/* Centered Configurator Column */}
        <div className="w-full max-w-[400px] mx-auto my-auto py-4 lg:py-8 space-y-8 ios-card-rise">
          {checkoutOpen && selectedPlan !== "free" ? (
            <PaymentCheckoutPanel
              tier={selectedPlan}
              backLabel={plan.name}
              onBack={() => setCheckoutOpen(false)}
              onSuccess={(snapshot) => {
                setTierSnapshot(snapshot);
              }}
            />
          ) : (
          <>
          {/* Switch */}
          <NorysPricingSwitch
            ariaLabel="Select subscription plan"
            options={SWITCH_OPTIONS}
            value={selectedPlan}
            onChange={setSelectedPlan}
            layoutId="subscribe-main-switch"
          />

          {/* Monumental Price & Plan Identity directly on #000 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 min-h-[26px]">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h2
                  className="text-[28px] font-medium tracking-[-0.025em] text-white leading-none"
                  style={{
                    fontFamily:
                      '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                  }}
                >
                  <RollingWord value={plan.name} reduced={prefersReducedMotion} />
                </h2>
                <span className="text-[13.5px] text-[#8E8E93]">
                  <RollingWord value={plan.subtitle} reduced={prefersReducedMotion} />
                </span>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {isCurrentPlan ? (
                  <motion.span
                    key="current-badge"
                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.2, ease: APPLE_EASE }}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#30D158] shrink-0"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#30D158]"
                      aria-hidden="true"
                    />
                    <span>Current</span>
                  </motion.span>
                ) : plan.introBadge ? (
                  <motion.span
                    key="launch-badge"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: APPLE_EASE }}
                    className="text-[12px] font-medium text-[#C8DCFF] shrink-0"
                  >
                    {plan.introBadge}
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="flex items-baseline gap-3 flex-wrap pt-1">
              <span className="text-[60px] sm:text-[68px] font-semibold tracking-[-0.045em] text-white leading-none tabular-nums">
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

              <AnimatePresence initial={false}>
                {plan.regularPrice > plan.price && (
                  <motion.span
                    key="regular-price"
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0, x: -6, filter: "blur(3px)" }
                    }
                    animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                    exit={
                      prefersReducedMotion
                        ? undefined
                        : { opacity: 0, x: -6, filter: "blur(3px)" }
                    }
                    transition={{ duration: 0.26, ease: APPLE_EASE }}
                    className="text-[22px] font-medium text-white/30 line-through tabular-nums leading-none"
                  >
                    <NumberFlow
                      value={plan.regularPrice}
                      format={{
                        style: "currency",
                        currency: "USD",
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      }}
                    />
                  </motion.span>
                )}
              </AnimatePresence>

              <span className="text-[15px] text-[#8E8E93]">
                <RollingWord value={plan.suffix} reduced={prefersReducedMotion} />
              </span>
            </div>

            <div className="min-h-[20px]">
              <RollingWord
                value={
                  plan.regularPrice > plan.price
                    ? `No auto-renewal · regularly $${plan.regularPrice.toFixed(2)}`
                    : "Start chatting right away, no commitment"
                }
                reduced={prefersReducedMotion}
                className="text-[13px] text-[#8E8E93] tabular-nums"
              />
            </div>
          </div>

          {/* Razor-Clean Hairline Spec Table (No Box Wrapper!) */}
          <dl className="border-y border-white/[0.09] divide-y divide-white/[0.07]">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[14px] text-[#8E8E93]">Daily messages</dt>
              <dd className="text-[15px] font-medium text-white tabular-nums">
                {plan.dailyCount !== null ? (
                  <span className="inline-flex items-baseline gap-1">
                    <NumberFlow value={plan.dailyCount} />
                    <span className="text-[13px] font-normal text-[#8E8E93]">
                      / day
                    </span>
                  </span>
                ) : (
                  <RollingWord
                    value="Unlimited"
                    reduced={prefersReducedMotion}
                    className="text-[#30D158]"
                  />
                )}
              </dd>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[14px] text-[#8E8E93]">Story memory</dt>
              <dd className="text-[15px] font-medium text-white">
                <RollingWord
                  value={plan.memoryLabel}
                  reduced={prefersReducedMotion}
                />
              </dd>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[14px] text-[#8E8E93]">Reply length</dt>
              <dd className="text-[15px] font-medium text-white">
                <RollingWord
                  value={plan.replyLabel}
                  reduced={prefersReducedMotion}
                />
              </dd>
            </div>
          </dl>

          {/* Primary Pill Action (Zero dangling "Return to chat") */}
          <div className="space-y-3">
            {isCurrentPlan ? (
              <div className="h-[52px] w-full rounded-full bg-[#1C1C1E] border border-white/[0.09] text-[#EBEBF5] text-[15px] font-medium flex items-center justify-center gap-2">
                <span
                  className="w-2 h-2 rounded-full bg-[#30D158]"
                  aria-hidden="true"
                />
                <span>Current plan</span>
              </div>
            ) : selectedPlan === "free" ? (
              <Link
                href="/chat"
                className="ios-press h-[52px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[15px] font-semibold flex items-center justify-center"
              >
                <RollingWord
                  value="Continue on Free"
                  reduced={prefersReducedMotion}
                />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="ios-press h-[52px] w-full rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[15px] font-semibold flex items-center justify-center"
              >
                <RollingWord
                  value={`Upgrade to ${plan.name}`}
                  reduced={prefersReducedMotion}
                />
              </button>
            )}

            <p className="text-[12px] text-[#8E8E93] text-center leading-relaxed pt-1">
              Daily limits reset at 00:00 UTC. Fair-use pacing applies to Shinobi.{" "}
              <Link
                href="/privacy#plans-and-fair-use"
                className="text-[#EBEBF5] hover:text-white underline underline-offset-2 decoration-white/25 hover:decoration-white/60 transition-colors whitespace-nowrap"
              >
                Privacy Policy
              </Link>
            </p>
          </div>

          {/* Mobile Feature List (shown below configurator on < lg) */}
          <div className="lg:hidden pt-6 border-t border-white/[0.08] space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[13px] font-medium text-[#8E8E93]">
                What&apos;s included
              </span>
              <span className="text-[12.5px] text-[#8E8E93] tabular-nums inline-flex items-baseline gap-1">
                <span className="text-white font-semibold">
                  <NumberFlow value={unlockedCount} />
                </span>
                <span>/ {totalFeatures}</span>
              </span>
            </div>

            <div className="h-[1.5px] w-full rounded-full bg-white/[0.1] overflow-hidden">
              <div
                style={{ transform: `scaleX(${completionRatio})` }}
                className="h-full w-full origin-left rounded-full bg-[#F5F5F7] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
              />
            </div>

            <ul className="space-y-2.5">
              {UNIFIED_PLAN_FEATURES.map((feat, idx) => {
                const included = feat.includedIn[selectedPlan];
                const delayMs = prefersReducedMotion ? 0 : idx * 20;
                return (
                  <li
                    key={feat.label}
                    style={{ transitionDelay: `${delayMs}ms` }}
                    className={`flex items-center gap-2.5 text-[13.5px] transition-colors duration-300 ${
                      included ? "text-[#EBEBF5]" : "text-white/30"
                    }`}
                  >
                    {included ? (
                      <Check
                        key={`${feat.label}-m-check`}
                        className="ios-check-pop w-3.5 h-3.5 text-[#C8DCFF] shrink-0"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        key={`${feat.label}-m-lock`}
                        className="w-3 h-3 text-white/25 shrink-0"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                    )}
                    <span>{feat.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          </>
          )}
        </div>

        {/* Quiet bottom balance spacer on desktop */}
        <p className="hidden lg:block text-right text-[12px] text-white/35">
          Your chats and memories stay safe if you ever change plans.
        </p>
      </section>
    </main>
  );
}
