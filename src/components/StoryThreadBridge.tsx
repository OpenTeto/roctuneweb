"use client";

import React, { useEffect, useRef } from "react";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Pure GPU-composited volumetric cobalt-ice optical ray bridge connecting:
 *  - WaveStoryCinema (Feature 04) -> ScrollCinemaTheatre (Midnight Train)
 *  - ScrollCinemaTheatre (Midnight Train) -> ScrollLitManifesto -> CobaltPortalFinale
 *
 * Uses multi-layered feathered light gradients (wide sapphire atmospheric spill +
 * electric cobalt energy sheath + feathered ice-white plasma core + traveling surge)
 * so it matches the optical ray in StoryLightFieldCanvas & RainWindowCanvas with
 * zero extra WebGL contexts and zero per-frame CSS blur().
 */
export function StoryThreadBridge({
  variant,
}: {
  variant: "to-theatre" | "to-manifesto";
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const surgeRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = false;
    let lastP = -1;

    const update = () => {
      raf = 0;
      const rect = wrap.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const p = reduced
        ? 0.55
        : clamp01((vh * 0.94 - rect.top) / (vh * 0.88 + rect.height));

      if (Math.abs(p - lastP) < 0.0008) return;
      lastP = p;

      const growth = reduced ? 1 : smooth(0.02, 0.52, p);
      const beamScale = 0.25 + growth * 0.75;
      const beamAlpha = reduced ? 0.95 : 0.45 + smooth(0.0, 0.28, p) * 0.55;

      if (beamRef.current) {
        beamRef.current.style.transform = `scaleY(${beamScale.toFixed(4)})`;
        beamRef.current.style.opacity = beamAlpha.toFixed(3);
      }

      if (surgeRef.current) {
        const travel = reduced ? 0.5 : smooth(0.06, 0.94, p);
        const surgeY = -20 + travel * 120;
        const surgeAlpha = reduced
          ? 0.7
          : smooth(0.05, 0.22, p) * (1 - smooth(0.84, 0.99, p)) * 0.95;
        surgeRef.current.style.transform = `translate3d(-50%, ${surgeY.toFixed(2)}%, 0)`;
        surgeRef.current.style.opacity = surgeAlpha.toFixed(3);
      }

      if (auraRef.current) {
        const auraAlpha = reduced
          ? 0.65
          : 0.35 + Math.sin(p * Math.PI) * 0.55;
        auraRef.current.style.opacity = auraAlpha.toFixed(3);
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
      { rootMargin: "200px 0px" }
    );
    io.observe(wrap);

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

  const isToTheatre = variant === "to-theatre";

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="relative h-[16svh] sm:h-[24svh] w-full overflow-hidden bg-[#000000] pointer-events-none select-none"
    >
      {/* Wide atmospheric sapphire volumetric light spill */}
      <div
        ref={auraRef}
        className="absolute inset-y-0 left-1/2 w-[300px] sm:w-[460px] -translate-x-1/2 will-change-opacity"
        style={{
          opacity: 0.45,
          background:
            "radial-gradient(50% 60% at 50% 50%, rgba(10,132,255,0.22) 0%, rgba(14,52,136,0.10) 48%, transparent 100%)",
        }}
      />

      {/* Multi-layered volumetric cobalt-ice ray beam (origin-top so light pours downward) */}
      <div
        ref={beamRef}
        className="absolute inset-y-0 left-1/2 w-24 sm:w-32 -translate-x-1/2 origin-top will-change-transform"
        style={{ transform: "scaleY(0.25)", opacity: 0.45 }}
      >
        {/* Outer feathered cobalt plasma bloom */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(10,132,255,0.06) 24%, rgba(10,132,255,0.34) 44%, rgba(64,156,255,0.52) 50%, rgba(10,132,255,0.34) 56%, rgba(10,132,255,0.06) 76%, transparent 100%)",
          }}
        />
        {/* Inner intense cobalt-ice sheath */}
        <div
          className="absolute inset-y-0 left-1/2 w-5 sm:w-6 -translate-x-1/2"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(10,132,255,0.48) 28%, rgba(184,220,255,0.92) 50%, rgba(10,132,255,0.48) 72%, transparent 100%)",
          }}
        />
        {/* Hot ice-white plasma core */}
        <div
          className="absolute inset-y-0 left-1/2 w-[2.5px] -translate-x-1/2"
          style={{
            background: isToTheatre
              ? "linear-gradient(to bottom, rgba(220,242,255,0.85) 0%, #eef7ff 50%, #eef7ff 100%)"
              : "linear-gradient(to bottom, #eef7ff 0%, #cfe8ff 60%, rgba(124,192,255,0.68) 100%)",
            boxShadow:
              "0 0 14px 2px rgba(10,132,255,0.85), 0 0 36px 5px rgba(10,132,255,0.38)",
          }}
        />
      </div>

      {/* Traveling volumetric plasma surge gliding down the ray with scroll */}
      <div
        ref={surgeRef}
        className="absolute top-0 left-1/2 h-28 sm:h-36 w-20 sm:w-28 will-change-transform"
        style={{
          opacity: 0,
          transform: "translate3d(-50%, -20%, 0)",
          background:
            "radial-gradient(50% 50% at 50% 50%, rgba(235,248,255,0.95) 0%, rgba(64,168,255,0.58) 26%, rgba(10,132,255,0.18) 58%, transparent 100%)",
        }}
      />
    </div>
  );
}
