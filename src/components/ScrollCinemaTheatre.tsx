"use client";

import React, { useEffect, useRef, useState } from "react";
import { RainWindowCanvas } from "./RainWindowCanvas";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const BEATS = [
  { num: "01", title: "Atmosphere first" },
  { num: "02", title: "Paced like real speech" },
  { num: "03", title: "Memory that stays quiet" },
] as const;

export function ScrollCinemaTheatre() {
  const trackRef = useRef<HTMLElement | null>(null);
  const scrollProgressRef = useRef<number>(0);
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const beat1Ref = useRef<HTMLDivElement | null>(null);
  const beat2Ref = useRef<HTMLDivElement | null>(null);
  const beat3Ref = useRef<HTMLDivElement | null>(null);
  const memoryRef = useRef<HTMLDivElement | null>(null);
  const [activeBeat, setActiveBeat] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shown = 0;
    let target = 0;
    let raf = 0;
    let visible = false;
    let lastBeat = 0;
    const lastReveal = new WeakMap<HTMLDivElement, number>();

    const read = () => {
      const rect = track.getBoundingClientRect();
      const total = Math.max(1, rect.height - window.innerHeight);
      target = clamp01(-rect.top / total);
    };

    const setReveal = (
      el: HTMLDivElement | null,
      inP: number,
      shiftY = 26
    ) => {
      if (!el) return;
      const o = clamp01(inP);
      const prev = lastReveal.get(el);
      if (prev !== undefined && Math.abs(o - prev) < 0.0008) return;
      lastReveal.set(el, o);
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(0, ${((1 - o) * shiftY).toFixed(1)}px, 0)`;
    };

    const draw = () => {
      const p = reduced ? 1 : shown;

      scrollProgressRef.current = p;

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.max(0.04, p).toFixed(4)})`;
      }

      // Choreographed 4-step scene unfolding naturally with scroll (GPU transform + opacity only)
      const b1 = smooth(0.02, 0.22, p);
      const b2 = smooth(0.24, 0.46, p);
      const b3 = smooth(0.46, 0.70, p);
      const mem = smooth(0.68, 0.90, p);

      setReveal(beat1Ref.current, b1, 24);
      setReveal(beat2Ref.current, b2, 26);
      setReveal(beat3Ref.current, b3, 28);
      setReveal(memoryRef.current, mem, 20);

      const nextBeat = p < 0.34 ? 0 : p < 0.68 ? 1 : 2;
      if (nextBeat !== lastBeat) {
        lastBeat = nextBeat;
        setActiveBeat(nextBeat);
      }
    };

    const tick = () => {
      raf = 0;
      const diff = target - shown;
      const lerp = window.innerWidth < 640 ? 0.22 : 0.11;
      shown = reduced || Math.abs(diff) < 0.0005 ? target : shown + diff * lerp;
      draw();
      if (shown !== target) raf = requestAnimationFrame(tick);
    };

    const kick = () => {
      if (!visible) return;
      read();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) kick();
      },
      { rootMargin: "120px" }
    );
    io.observe(track);

    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    read();
    shown = target;
    draw();

    return () => {
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const jumpToBeat = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const total = Math.max(1, track.offsetHeight - window.innerHeight);
    const stops = [0.22, 0.56, 0.94];
    const top = track.offsetTop + total * (stops[index] ?? 0);
    window.scrollTo({ top, behavior: "smooth" });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mouseRef.current = {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  };

  const handlePointerLeave = () => {
    mouseRef.current = { x: 0.5, y: 0.5 };
  };

  return (
    <section
      id="how-it-works"
      ref={trackRef}
      aria-label="Interactive cinema scroll scene"
      className="relative h-[200svh] sm:h-[270svh] w-full bg-[#000000]"
    >
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="sticky top-0 h-svh w-full overflow-hidden"
      >
        {/* Full-bleed real-time 60fps WebGL cobalt midnight rain filaments */}
        <div className="absolute inset-0 bg-[#000000]">
          <RainWindowCanvas
            scrollProgressRef={scrollProgressRef}
            mouseRef={mouseRef}
          />
          {/* Seamless top & bottom obsidian dissolve into #000000 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(to bottom, #000000 0%, rgba(0,0,0,0.22) 16%, rgba(0,0,0,0.08) 52%, rgba(0,0,0,0.34) 82%, #000000 100%)",
            }}
          />
          {/* Left-side soft readability veil leaving the rainy bokeh window luminous on center-right */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(72% 88% at 74% 48%, rgba(0,0,0,0.04) 0%, rgba(0,0,0,0.44) 68%, rgba(0,0,0,0.78) 100%)",
            }}
          />
        </div>

        {/* Full-bleed editorial cinema composition */}
        <div className="relative z-10 mx-auto flex h-full max-w-[1320px] flex-col justify-between px-5 pt-16 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-12 sm:pt-28 sm:pb-14">
          {/* Top quiet film header */}
          <div className="flex items-end justify-between gap-6">
            <div>
              <h2
                style={{
                  fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                }}
                className="text-[clamp(1.65rem,7.2vw,2.1rem)] sm:text-[clamp(2rem,4.2vw,3.3rem)] font-medium leading-[1.05] sm:leading-[1.03] tracking-[-0.03em] text-[#f5f5f7] text-balance"
              >
                Reads like a text.{" "}
                <span className="italic font-normal text-[#c7c7cc]">
                  Feels like midnight.
                </span>
              </h2>
            </div>

            <div className="hidden items-center gap-6 sm:flex">
              {BEATS.map((beat, idx) => {
                const active = activeBeat === idx;
                return (
                  <button
                    key={beat.num}
                    type="button"
                    onClick={() => jumpToBeat(idx)}
                    className={`whitespace-nowrap shrink-0 text-left transition-opacity duration-300 cursor-pointer ${
                      active ? "opacity-100" : "opacity-35 hover:opacity-75"
                    }`}
                  >
                    <span className="tabular-nums block text-[11px] font-medium text-[#64b5ff]">
                      {beat.num}
                    </span>
                    <span className="mt-0.5 block text-[13px] font-medium text-[#f5f5f7]">
                      {beat.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center-left floating story stream — zero boxes, pure cinema typography & glass bubbles */}
          <div className="my-auto grid grid-cols-1 items-end gap-5 sm:gap-10 lg:grid-cols-12">
            <div className="space-y-3 sm:space-y-5 lg:col-span-7">
              {/* Beat 1: Stage direction */}
              <div ref={beat1Ref} style={{ opacity: 0 }} className="max-w-xl will-change-transform">
                <p
                  style={{
                    fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                  }}
                  className="text-[1.02rem] leading-[1.38] sm:text-[clamp(1.2rem,2.1vw,1.65rem)] italic sm:leading-[1.4] text-[#d4d4d8]"
                >
                  The 11:48 express slows past the outer lights. Sakura rests two
                  fingers against the rain-streaked glass, watching the platform
                  blur past.
                </p>
              </div>

              {/* Beat 2: Your spoken line */}
              <div
                ref={beat2Ref}
                style={{ opacity: 0 }}
                className="flex justify-start will-change-transform sm:pl-14"
              >
                <div className="max-w-[92%] sm:max-w-md rounded-[20px] sm:rounded-[22px] rounded-br-[6px] bg-[#0a84ff] px-4 py-2.5 sm:px-5 sm:py-3 text-[14px] sm:text-[15.5px] leading-snug text-white shadow-[0_18px_45px_-14px_rgba(10,132,255,0.75)]">
                  You already knew I kept the return ticket.
                </div>
              </div>

              {/* Beat 3: Two-part paced character reply */}
              <div ref={beat3Ref} style={{ opacity: 0 }} className="space-y-2 sm:space-y-2.5 will-change-transform">
                <div className="w-fit max-w-[92%] sm:max-w-md rounded-[20px] sm:rounded-[22px] rounded-bl-[6px] bg-[#0c0e14]/65 px-4 py-2.5 sm:px-5 sm:py-3 text-[14px] sm:text-[15.5px] text-[#f5f5f7] backdrop-blur-md ring-1 ring-white/[0.14]">
                  Since Kyoto.
                </div>
                <div className="w-fit max-w-[92%] sm:max-w-lg rounded-[20px] sm:rounded-[22px] rounded-bl-[6px] bg-[#0c0e14]/65 px-4 py-2.5 sm:px-5 sm:py-3 text-[14px] sm:text-[15.5px] leading-snug text-[#f5f5f7] backdrop-blur-md ring-1 ring-white/[0.14]">
                  I just wanted to see if you would tell me before the last stop.
                </div>
              </div>
            </div>

            {/* Right margin: Quiet whisper memory filament (no heavy box!) */}
            <div
              ref={memoryRef}
              style={{ opacity: 0 }}
              className="will-change-transform lg:col-span-5 lg:pl-10"
            >
              <div className="border-t border-[#0a84ff]/50 pt-3 sm:pt-4">
                <p className="text-[11px] sm:text-[12px] font-medium tracking-[0.02em] text-[#64b5ff]">
                  Saved quietly in the background
                </p>
                <p className="mt-1.5 sm:mt-2 text-[13.5px] sm:text-[15px] leading-[1.5] sm:leading-[1.55] text-[#f5f5f7]">
                  Return ticket was stamped yesterday. Sakura noticed it at the
                  station—she is waiting for honesty, not excuses.
                </p>
              </div>
            </div>
          </div>

          {/* Bottom scroll filament */}
          <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6">
            <span className="text-[11px] tabular-nums tracking-[0.12em] text-white/45 sm:hidden">
              <span className="text-[#64b5ff]">{BEATS[activeBeat]?.num}</span> / 03
            </span>
            <div className="relative h-[2px] w-36 overflow-hidden rounded-full bg-white/[0.12] sm:w-64">
              <div
                ref={progressBarRef}
                className="h-full w-full origin-left bg-[#0a84ff] shadow-[0_0_14px_#0a84ff]"
                style={{ transform: "scaleX(0.04)" }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
