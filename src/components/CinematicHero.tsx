"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ORBIT_FONTS } from "./ui/orbit-fonts";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function CinematicHero({
  onNavigate,
  id = "hero-stage",
}: {
  onNavigate?: (href: string) => void;
  id?: string;
}) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const ctaBtnRef = useRef<HTMLAnchorElement | null>(null);

  // Smooth scroll-recede handoff + subtle damped depth parallax
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const parallax = { x: 0, y: 0, tx: 0, ty: 0 };

    const update = () => {
      raf = 0;
      const vh = window.innerHeight || 900;
      const scrollP = clamp01(window.scrollY / (vh * 0.68));

      const k = reduced ? 1 : 0.08;
      parallax.x += (parallax.tx - parallax.x) * k;
      parallax.y += (parallax.ty - parallax.y) * k;

      if (contentRef.current) {
        const scale = reduced ? 1 : 1 - scrollP * 0.045;
        const liftY = reduced ? 0 : -scrollP * 26 + parallax.y;
        const shiftX = reduced ? 0 : parallax.x;
        const opacity = reduced ? 1 : 1 - scrollP * 0.92;
        contentRef.current.style.transform = `translate3d(${shiftX.toFixed(2)}px, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        contentRef.current.style.opacity = opacity.toFixed(3);
      }

      const settled =
        Math.abs(parallax.tx - parallax.x) < 0.04 &&
        Math.abs(parallax.ty - parallax.y) < 0.04;
      if (!settled) {
        raf = requestAnimationFrame(update);
      }
    };

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    const onScroll = () => {
      if (window.scrollY <= (window.innerHeight || 900) * 1.1) {
        wake();
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const h = window.innerHeight || 900;
      if (window.scrollY > h * 0.95) return;
      const w = window.innerWidth || 1440;
      const nx = clamp01(e.clientX / w);
      const ny = clamp01(e.clientY / h);
      parallax.tx = (nx - 0.5) * -8;
      parallax.ty = (ny - 0.5) * -5;
      wake();
    };
    const onPointerLeave = () => {
      if (window.scrollY > (window.innerHeight || 900) * 0.95) return;
      parallax.tx = 0;
      parallax.ty = 0;
      wake();
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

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

  return (
    <section
      id={id}
      className="relative flex h-svh w-full flex-col justify-between overflow-hidden bg-[#000000] text-[#f5f5f7] select-none"
    >
      {/* Preserve inlined Orbit Inter & Orbit Newsreader fonts globally */}
      <style>{ORBIT_FONTS}</style>

      {/* Pitch-black obsidian depth with a barely-there midnight breath at the very top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(64% 34% at 50% 4%, rgba(14,44,104,0.09) 0%, rgba(0,0,0,0) 72%)",
        }}
      />

      {/* Minimalist Floating Header */}
      <header className="norys-hero-nav relative z-20 mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 pt-5 sm:px-10 sm:pt-8 lg:px-14">
        <Link
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.("/");
          }}
          style={{
            fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
          }}
          className="text-[24px] sm:text-[26px] font-medium leading-none tracking-[-0.03em] text-[#f5f5f7] transition-opacity duration-200 hover:opacity-80"
        >
          Norys
        </Link>

        <a
          href="#waitlist"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.("#waitlist");
          }}
          className="ios-press group inline-flex h-[38px] sm:h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full bg-white/[0.08] px-4 sm:px-5 text-[13px] sm:text-[13.5px] font-medium tracking-[-0.01em] text-[#f5f5f7] ring-1 ring-white/[0.15] backdrop-blur-md transition-all duration-300 hover:bg-[#f5f5f7] hover:text-[#0c0c0e] hover:ring-transparent"
        >
          <span>Join Waitlist</span>
          <ArrowUpRight
            className="h-3.5 w-3.5 opacity-80 transition-transform duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            strokeWidth={2.1}
            aria-hidden="true"
          />
        </a>
      </header>

      {/* Centerpiece Editorial Stage — balanced cleanly above the single unified cobalt wave */}
      <div
        ref={contentRef}
        className="relative z-10 mx-auto flex w-full max-w-[1160px] flex-1 flex-col items-center justify-center px-5 pb-32 text-center will-change-transform sm:px-10 sm:pb-44"
      >
        <h1
          style={{
            fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
          }}
          className="max-w-[15ch] text-[clamp(2.55rem,11vw,3.35rem)] sm:text-[clamp(3.1rem,7.8vw,6.85rem)] font-medium leading-[1.02] sm:leading-[1.0] tracking-[-0.042em] text-[#f5f5f7] text-balance"
        >
          <span className="block overflow-hidden pt-[0.16em] -mt-[0.16em] pb-[0.08em]">
            <span className="norys-hero-line-1 block">A quiet place</span>
          </span>
          <span className="block overflow-hidden pt-[0.18em] -mt-[0.18em] pb-[0.14em]">
            <span className="norys-hero-line-2 block">
              for stories{" "}
              <span className="italic font-normal text-[#c8dcff]">
                that stick.
              </span>
            </span>
          </span>
        </h1>

        <p className="norys-hero-sub mt-5 max-w-[34ch] text-[15px] leading-[1.55] tracking-[-0.012em] text-[#a1a1aa] text-balance sm:mt-7 sm:max-w-none sm:text-[18px]">
          Characters with a real memory. Stories that never reset.
        </p>

        {/* Signature Magnetic Hardware-Feel Waitlist CTA (mirrors footer) */}
        <div className="norys-hero-cta mt-6 sm:mt-8">
          <a
            ref={ctaBtnRef}
            href="#waitlist"
            onPointerMove={handleCtaMove}
            onPointerLeave={handleCtaLeave}
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.("#waitlist");
            }}
            className="group inline-flex h-[52px] sm:h-[58px] items-center gap-3.5 sm:gap-4 whitespace-nowrap shrink-0 rounded-full bg-[#f5f5f7] pl-6 pr-2 sm:pl-7 sm:pr-2.5 text-[15px] sm:text-[15.5px] font-medium tracking-[-0.012em] text-[#0c0c0e] shadow-[0_22px_56px_-14px_rgba(0,0,0,0.75),0_0_0_1px_rgba(255,255,255,0.42)] transition-[transform,background-color,box-shadow] duration-300 ease-out hover:bg-white hover:shadow-[0_26px_64px_-12px_rgba(10,132,255,0.62),0_0_0_1px_rgba(255,255,255,0.72)]"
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
    </section>
  );
}
