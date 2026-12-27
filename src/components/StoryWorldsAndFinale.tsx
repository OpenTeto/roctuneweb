"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUp } from "lucide-react";
import { FooterAuroraCanvas } from "./FooterAuroraCanvas";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/* ──────────────────────────────────────────────────────────────────────────
 * Full-Width Scroll-Lit Statement (Single Monumental Editorial Beat)
 * ────────────────────────────────────────────────────────────────────────── */

type ManifestoToken = {
  text: string;
  accent?: boolean;
};

const MANIFESTO_TOKENS: ManifestoToken[] = [
  { text: "Built" },
  { text: "for" },
  { text: "the" },
  { text: "nights" },
  { text: "when" },
  { text: "a" },
  { text: "story" },
  { text: "feels" },
  { text: "too", accent: true },
  { text: "real", accent: true },
  { text: "to", accent: true },
  { text: "close.", accent: true },
];

export function ScrollLitManifesto() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const sec = sectionRef.current;
    if (!sec) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = false;
    let lastP = -1;

    const update = () => {
      raf = 0;
      const rect = sec.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const p = reduced
        ? 1
        : clamp01((vh * 0.8 - rect.top) / (rect.height * 0.52 + vh * 0.32));

      if (Math.abs(p - lastP) < 0.0005) return;
      lastP = p;

      const total = MANIFESTO_TOKENS.length;
      for (let i = 0; i < total; i++) {
        const el = wordRefs.current[i];
        if (!el) continue;
        const start = (i / total) * 0.72;
        const local = clamp01((p - start) / 0.24);
        const lit = local * local * (3 - 2 * local);
        el.style.opacity = (0.14 + lit * 0.86).toFixed(3);
        el.style.transform = `translate3d(0, ${((1 - lit) * 6).toFixed(2)}px, 0)`;
      }
    };

    const onScroll = () => {
      if (!visible) return;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(update);
      },
      { rootMargin: "150px 0px" }
    );
    io.observe(sec);

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      id="manifesto"
      ref={sectionRef}
      className="relative bg-[#000000] py-24 sm:py-48"
    >
      <div className="mx-auto max-w-[1160px] px-5 sm:px-10">
        <p
          style={{
            fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
          }}
          className="max-w-[20ch] text-[clamp(2.05rem,8.6vw,2.65rem)] sm:text-[clamp(2.45rem,5.6vw,4.85rem)] font-medium leading-[1.08] tracking-[-0.036em] text-[#f5f5f7] text-balance"
        >
          {MANIFESTO_TOKENS.map((tok, idx) => (
            <React.Fragment key={idx}>
              <span
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                style={{ opacity: 0.14 }}
                className={
                  tok.accent
                    ? "inline-block italic font-normal text-[#409cff] will-change-transform"
                    : "inline-block text-[#f5f5f7] will-change-transform"
                }
              >
                {tok.text}
              </span>{" "}
            </React.Fragment>
          ))}
        </p>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * ACT IV: Monolithic Obsidian Sanctuary — Live WebGL Cobalt Silk Footer
 * ────────────────────────────────────────────────────────────────────────── */

export function CobaltPortalFinale({
  onNavigate,
}: {
  onNavigate: (href: string) => void;
}) {
  const footerRef = useRef<HTMLElement | null>(null);
  const vesselRef = useRef<HTMLDivElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const ctaWrapRef = useRef<HTMLDivElement | null>(null);
  const ctaBtnRef = useRef<HTMLAnchorElement | null>(null);

  const scrollProgressRef = useRef(0);
  const mouseRef = useRef({ x: 0.74, y: 0.36 });

  // Scroll-driven vessel elevation + masked serif rise
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = false;
    let lastRaw = -1;

    const update = () => {
      raf = 0;
      const rect = footer.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const revealSpan = window.innerWidth < 640 ? vh * 0.56 : vh * 0.72;
      const raw = reduced ? 1 : clamp01((vh - rect.top) / revealSpan);
      if (Math.abs(raw - lastRaw) < 0.0005) return;
      lastRaw = raw;

      const eased = 1 - Math.pow(1 - raw, 3);
      scrollProgressRef.current = eased;

      if (vesselRef.current) {
        const scale = 0.86 + eased * 0.14;
        const ty = (1 - eased) * 42;
        vesselRef.current.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }

      const l1 = reduced ? 1 : clamp01((raw - 0.14) / 0.56);
      const l1Ease = 1 - Math.pow(1 - l1, 3);
      if (line1Ref.current) {
        line1Ref.current.style.transform = `translate3d(0, ${((1 - l1Ease) * 105).toFixed(2)}%, 0)`;
        line1Ref.current.style.opacity = (0.1 + l1Ease * 0.9).toFixed(3);
      }

      const l2 = reduced ? 1 : clamp01((raw - 0.24) / 0.58);
      const l2Ease = 1 - Math.pow(1 - l2, 3);
      if (line2Ref.current) {
        line2Ref.current.style.transform = `translate3d(0, ${((1 - l2Ease) * 105).toFixed(2)}%, 0)`;
        line2Ref.current.style.opacity = (0.1 + l2Ease * 0.9).toFixed(3);
      }

      const ctaP = reduced ? 1 : clamp01((raw - 0.34) / 0.52);
      const ctaEase = 1 - Math.pow(1 - ctaP, 3);
      if (ctaWrapRef.current) {
        ctaWrapRef.current.style.transform = `translate3d(0, ${((1 - ctaEase) * 18).toFixed(2)}px, 0)`;
        ctaWrapRef.current.style.opacity = ctaEase.toFixed(3);
      }
    };

    const onScroll = () => {
      if (!visible) return;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(update);
      },
      { rootMargin: "150px 0px" }
    );
    io.observe(footer);

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const handleVesselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseRef.current = {
      x: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
      y: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const handleVesselPointerLeave = () => {
    mouseRef.current = { x: 0.74, y: 0.36 };
  };

  const handleCtaMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType === "touch") return;
    const btn = ctaBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 6;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 4;
    btn.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
  };

  const handleCtaLeave = () => {
    if (ctaBtnRef.current) {
      ctaBtnRef.current.style.transform = "translate3d(0, 0, 0)";
    }
  };

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <footer
      ref={footerRef}
      className="relative w-full bg-[#000000] px-3 pb-4 pt-6 sm:px-6 sm:pb-6 sm:pt-10"
    >
      {/* Sculpted monolithic obsidian sanctuary with live WebGL cobalt silk shader */}
      <div
        ref={vesselRef}
        onPointerMove={handleVesselPointerMove}
        onPointerLeave={handleVesselPointerLeave}
        className="relative mx-auto max-w-[1440px] overflow-hidden rounded-[28px] border border-white/[0.11] bg-[#050609] shadow-[0_-24px_100px_-36px_rgba(10,132,255,0.28)] will-change-transform sm:rounded-[40px]"
      >
        {/* Live 60fps domain-warped liquid cobalt silk shader */}
        <FooterAuroraCanvas
          scrollProgressRef={scrollProgressRef}
          mouseRef={mouseRef}
        />

        {/* Crisp glass top-rim specular edge catching the silk light */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.24] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[8%] top-0 h-px w-[38%] bg-gradient-to-r from-transparent via-[#64b5ff]/60 to-transparent"
        />

        {/* Editorial interior */}
        <div className="relative z-10 flex flex-col justify-between px-6 pb-7 pt-11 sm:px-14 sm:pb-11 sm:pt-24 lg:px-20 lg:pb-12 lg:pt-28">
          {/* Upper stage: Asymmetric display headline + magnetic hardware-feel CTA */}
          <div className="flex flex-col items-start justify-between gap-9 sm:gap-12 lg:flex-row lg:items-end lg:gap-16">
            <h2
              style={{
                fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
              }}
              className="max-w-[13ch] text-[clamp(2.2rem,9.5vw,2.85rem)] sm:text-[clamp(2.7rem,6.3vw,5.4rem)] font-medium leading-[1.0] sm:leading-[0.98] tracking-[-0.04em] text-[#f5f5f7]"
            >
              <span className="block overflow-hidden pb-[0.05em]">
                <span ref={line1Ref} className="block will-change-transform">
                  Start something
                </span>
              </span>
              <span className="block overflow-hidden pb-[0.12em]">
                <span ref={line2Ref} className="block will-change-transform">
                  worth{" "}
                  <span className="italic font-normal text-[#c8dcff]">
                    staying up for.
                  </span>
                </span>
              </span>
            </h2>

            <div
              ref={ctaWrapRef}
              className="flex flex-col items-start gap-4 lg:items-end will-change-transform"
            >
              <a
                ref={ctaBtnRef}
                href="#waitlist"
                onPointerMove={handleCtaMove}
                onPointerLeave={handleCtaLeave}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate("#waitlist");
                }}
                className="group inline-flex h-[52px] sm:h-[58px] items-center gap-3.5 sm:gap-4 whitespace-nowrap shrink-0 rounded-full bg-[#f5f5f7] pl-6 pr-2 sm:pl-7 sm:pr-2.5 text-[15px] sm:text-[15.5px] font-medium tracking-[-0.012em] text-[#0c0c0e] shadow-[0_20px_50px_-14px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.4)] transition-[transform,background-color,box-shadow] duration-300 ease-out hover:bg-white hover:shadow-[0_24px_60px_-12px_rgba(10,132,255,0.55),0_0_0_1px_rgba(255,255,255,0.7)]"
              >
                <span>Join Waitlist</span>
                <span className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center overflow-hidden rounded-full bg-[#0c0c0e] text-white transition-colors duration-300 group-hover:bg-[#0a84ff]">
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-300 ease-out group-hover:translate-x-7"
                    strokeWidth={2.1}
                    aria-hidden="true"
                  />
                  <ArrowRight
                    className="absolute h-4 w-4 -translate-x-7 transition-transform duration-300 ease-out group-hover:translate-x-0"
                    strokeWidth={2.1}
                    aria-hidden="true"
                  />
                </span>
              </a>
            </div>
          </div>

          {/* Lower stage: Generous breath + architectural hairline + quiet balanced bar */}
          <div className="mt-12 sm:mt-28 lg:mt-36">
            <div
              aria-hidden="true"
              className="h-px w-full bg-white/[0.12]"
            />

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-5 pt-6 sm:flex-nowrap sm:flex-row sm:items-center sm:gap-7 sm:pt-8">
              {/* Left: Crisp serif wordmark signature (no clutter, no email) */}
              <div className="flex items-baseline gap-3.5">
                <Link
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate("/");
                  }}
                  style={{
                    fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                  }}
                  className="text-[24px] font-medium leading-none tracking-[-0.03em] text-[#f5f5f7] transition-opacity hover:opacity-80"
                >
                  Norys
                </Link>
                <span className="text-[13px] text-white/40">© 2026</span>
              </div>

              {/* Center: Quiet single-line navigation */}
              <nav
                aria-label="Footer"
                className="flex flex-wrap items-center gap-7 text-[14px] sm:gap-9"
              >
                <Link
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate("/");
                  }}
                  className="whitespace-nowrap shrink-0 text-white/60 transition-colors duration-200 hover:text-white"
                >
                  Overview
                </Link>
                <a
                  href="#how-it-works"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToId("how-it-works");
                  }}
                  className="whitespace-nowrap shrink-0 text-white/60 transition-colors duration-200 hover:text-white"
                >
                  Story
                </a>
                <Link
                  href="/privacy"
                  className="whitespace-nowrap shrink-0 text-white/60 transition-colors duration-200 hover:text-white"
                >
                  Privacy
                </Link>
              </nav>

              {/* Right: Sculptural circular Back-to-Top button with dual-arrow glide */}
              <button
                type="button"
                aria-label="Back to top"
                onClick={() => onNavigate("/")}
                className="group relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-white/[0.06] text-white/80 ring-1 ring-white/[0.15] backdrop-blur-md transition-all duration-300 hover:bg-[#f5f5f7] hover:text-[#0c0c0e] hover:ring-transparent"
              >
                <ArrowUp
                  className="h-4 w-4 transition-transform duration-300 ease-out group-hover:-translate-y-7"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <ArrowUp
                  className="absolute h-4 w-4 translate-y-7 transition-transform duration-300 ease-out group-hover:translate-y-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
