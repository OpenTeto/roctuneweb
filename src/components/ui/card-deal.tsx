"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import {
  RisingWaveCanvas,
  buildWaveDomePolygon,
  type RisingWaveHandle,
} from "./scroll-gradient-reveal";

export type DealCard = {
  /** The card's face. It fills the card, so size type with container units (cqw) if you like. It's drawn twice:
   *  plain, and filled with the light while it flies. Colour it with var(--deal-bg), var(--deal-ink) and
   *  var(--deal-mute) (with your own fallbacks) and the filled copy picks up the light's colours. */
  content: ReactNode;
  /** What screen readers hear for this card. */
  label: string;
};

export type HeroWaveOverlayConfig = {
  /** Pinned hero element kept completely stationary while the rising blue wave passes over it. */
  hero: ReactNode;
  /** Screens of scroll travel for the rising blue wave before cards begin dealing. */
  waveLength?: number;
  gradient?: string[];
  afterColor?: string;
  waveHeight?: number;
  waveWidth?: number;
  wavePosition?: number;
  softness?: number;
  grain?: number;
  /** Initial resting reveal (0..0.3) so a single unified cobalt wave rests & breathes at the bottom of the hero and rises seamlessly on scroll. */
  restReveal?: number;
};

type Props = {
  cards: DealCard[];
  /** Grid columns on wider screens. Phones get one, full width, and scroll through it. */
  columns?: number;
  /** Card height as a share of its width. */
  aspect?: number;
  /** Corner radius of the cards, in pixels. */
  radius?: number;
  /** Height of the card-deal portion of the section, in screens. More is slower. */
  length?: number;
  /** The light: cards fill with it as they fly in and drain to plain a beat after landing, and it glows through the
   *  gaps after them, following the pointer. */
  tint?: string;
  /** Text colour on a card while it's filled with the light. */
  tintInk?: string;
  /** How far the cards curl in flight, in degrees across the card. */
  curl?: number;
  /** Share of the screen kept free above and below the grid. */
  headroom?: number;
  footroom?: number;
  /** Optional pinned hero + rising blue wave transition integrated in the same sticky viewport so the
   *  headline behind the wave emerges directly out of the curved blue-to-black ribbon with zero jump. */
  heroOverlay?: HeroWaveOverlayConfig;
  id?: string;
  /** Layers inside the pinned screen, under the cards. They can read --p (scroll progress), --form (how many have
   *  landed, 0 to 1) and --pan (how far a phone's stack has scrolled up, in pixels). */
  children?: ReactNode;
  className?: string;
};

const SEG = 8; // strips per card: smooth paper curl at a fraction of the compositing cost
const HALF = SEG / 2;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A card's face: plain, the same face filled with the light under a soft mask, and the shading. */
function Face({ card }: { card: DealCard }) {
  return (
    <>
      <div className="absolute inset-0">{card.content}</div>
      <div
        className="absolute inset-0"
        style={{
          ["--deal-bg" as string]: "color-mix(in srgb, var(--tint) 85%, #161619)",
          ["--deal-ink" as string]: "var(--tint-ink)",
          ["--deal-mute" as string]:
            "color-mix(in srgb, var(--tint-ink) 72%, transparent)",
          maskImage:
            "radial-gradient(circle at 100% 0%, #000 calc(var(--fill) * 150% - 40%), transparent calc(var(--fill) * 150%))",
          WebkitMaskImage:
            "radial-gradient(circle at 100% 0%, #000 calc(var(--fill) * 150% - 40%), transparent calc(var(--fill) * 150%))",
        }}
      >
        {card.content}
      </div>
      <span
        className="pointer-events-none absolute inset-0"
        style={{ background: "var(--shade)", opacity: "var(--sh)" }}
      />
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(270deg, var(--shade), transparent 45%)",
          opacity: "var(--edge-r)",
        }}
      />
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(90deg, var(--shade), transparent 45%)",
          opacity: "var(--edge-l)",
        }}
      />
    </>
  );
}

/** Lightweight strip face used while the card is curled in flight (no per-strip maskImage). */
function StripFace({ card }: { card: DealCard }) {
  return (
    <>
      <div
        className="absolute inset-0"
        style={
          {
            "--deal-bg":
              "color-mix(in srgb, var(--tint) calc(var(--fill) * 85%), #161619)",
            "--deal-ink": "#f5f5f7",
            "--deal-mute":
              "color-mix(in srgb, #ffffff calc(var(--fill) * 28% + 56%), transparent)",
          } as CSSProperties
        }
      >
        {card.content}
      </div>
      <span
        className="pointer-events-none absolute inset-0"
        style={{ background: "var(--shade)", opacity: "var(--sh)" }}
      />
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(270deg, var(--shade), transparent 45%)",
          opacity: "var(--edge-r)",
        }}
      />
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background: "linear-gradient(90deg, var(--shade), transparent 45%)",
          opacity: "var(--edge-l)",
        }}
      />
    </>
  );
}

/** One strip of a card: its slice of the face, and the next strip hinged on its far edge. */
function Strip({ card, side, k }: { card: DealCard; side: 1 | -1; k: number }) {
  const a = side > 0 ? 0.5 + k / SEG : 0.5 - (k + 1) / SEG;
  const b = 1 - a - 1 / SEG;
  const pct = (v: number) => `calc(${(v * 100).toFixed(3)}% - 1px)`;
  const turn =
    side > 0
      ? `rotateY(calc(var(--r) * ${k === 0 ? 0.5 : 1}deg))`
      : `rotateY(calc(var(--l) * ${k === 0 ? -0.5 : -1}deg))`;
  return (
    <div
      className="absolute top-0 h-full [transform-style:preserve-3d]"
      style={{
        width: k === 0 ? `${100 / SEG}%` : "100%",
        ...(side > 0
          ? { left: k === 0 ? "50%" : "100%", transformOrigin: "0 50%" }
          : { right: k === 0 ? "50%" : "100%", transformOrigin: "100% 50%" }),
        transform: turn,
      }}
    >
      <div
        className="absolute top-0 h-full overflow-hidden"
        style={{
          left: `${(-a * SEG * 100).toFixed(3)}%`,
          width: `${SEG * 100}%`,
          borderRadius: "var(--radius)",
          clipPath: `inset(0 ${pct(b)} 0 ${pct(a)})`,
        }}
      >
        <StripFace card={card} />
      </div>
      {k + 1 < HALF && (
        <div className="absolute inset-0 [transform-style:preserve-3d]">
          <Strip card={card} side={side} k={k + 1} />
        </div>
      )}
    </div>
  );
}

export function CardDeal({
  cards,
  columns = 2,
  aspect = 0.6,
  radius = 24,
  length = 3.6,
  tint = "#0a45ff",
  tintInk = "#ffffff",
  curl = 100,
  headroom = 0.16,
  footroom = 0.12,
  heroOverlay,
  id,
  children,
  className = "",
}: Props) {
  const section = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heroLayerRef = useRef<HTMLDivElement>(null);
  const domeLayerRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<RisingWaveHandle>(null);

  const hasHeroWave = Boolean(heroOverlay);
  const waveLength = hasHeroWave ? (heroOverlay?.waveLength ?? 1.25) : 0;
  const waveHeight = heroOverlay?.waveHeight ?? 0.6;
  const waveWidth = heroOverlay?.waveWidth ?? 0.25;
  const wavePosition = heroOverlay?.wavePosition ?? 0.5;
  const softness = heroOverlay?.softness ?? 0.5;
  const restReveal = hasHeroWave ? clamp(heroOverlay?.restReveal ?? 0, 0, 0.35) : 0;

  const settings = useRef({
    columns,
    aspect,
    length,
    curl,
    headroom,
    footroom,
    hasHeroWave,
    waveLength,
    waveHeight,
    waveWidth,
    wavePosition,
    softness,
    restReveal,
  });
  useEffect(() => {
    settings.current = {
      columns,
      aspect,
      length,
      curl,
      headroom,
      footroom,
      hasHeroWave,
      waveLength,
      waveHeight,
      waveWidth,
      wavePosition,
      softness,
      restReveal,
    };
  });

  useEffect(() => {
    const sec = section.current!;
    const pane = panel.current!;
    const els = [...pane.querySelectorAll<HTMLDivElement>("[data-card]")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const n = els.length;
    let raf = 0;
    let then = performance.now();
    const startClock = then;
    let P = -1;
    let W_P = -1;
    let W = 0;
    let H = 0;
    let size = { w: 0, h: 0 };
    let grid: { x: number; y: number }[] = [];
    let overflow = 0;
    let side: number[] = [];
    const sway = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    const layout = () => {
      W = pane.clientWidth;
      H = pane.clientHeight;
      const { columns, aspect, length, headroom, footroom, waveLength } =
        settings.current;
      const phone = W < 640;
      const cols = phone ? 1 : Math.min(columns, n);
      const rows = Math.ceil(n / cols);
      const gap = phone ? 14 : Math.min(22, Math.max(12, W * 0.014));
      const availW = Math.min(W * 0.9, 1100);
      const availH = H * (1 - headroom - footroom);
      const w = phone
        ? Math.min(availW, 520)
        : Math.min(
            (availW - gap * (cols - 1)) / cols,
            (availH - gap * (rows - 1)) / rows / aspect,
          );
      size = { w, h: w * aspect };
      const totalW = cols * w + (cols - 1) * gap;
      const totalH = rows * size.h + (rows - 1) * gap;
      overflow = Math.max(0, totalH - availH);
      const top = H * headroom + Math.max(0, (availH - totalH) / 2) - H / 2;
      side = els.map((_, i) =>
        cols === 1 ? (i % 2 ? 1 : -1) : i % cols < cols / 2 ? -1 : 1,
      );
      grid = els.map((_, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        return {
          x: -totalW / 2 + c * (w + gap) + w / 2,
          y: top + r * (size.h + gap) + size.h / 2,
        };
      });
      els.forEach((el) => {
        el.style.width = `${w}px`;
        el.style.height = `${size.h}px`;
        el.style.margin = `${-size.h / 2}px 0 0 ${-w / 2}px`;
      });
      pane.style.perspective = `${Math.max(900, W * 1.1)}px`;
      sec.style.height = `calc(${length + waveLength} * 100svh + ${Math.round(overflow * 1.6)}px)`;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - then) / 1000);
      then = now;
      const {
        curl,
        hasHeroWave,
        waveLength,
        waveHeight,
        waveWidth,
        wavePosition,
        softness,
        restReveal,
      } = settings.current;

      const rect = sec.getBoundingClientRect();
      const totalScroll = Math.max(1, rect.height - H);
      const scrolled = -rect.top;

      let waveTarget = 1;
      let target = 0;
      let isHeroResting = false;

      if (hasHeroWave) {
        const wavePx = Math.max(1, waveLength * H);
        const cardPx = Math.max(1, totalScroll - wavePx);
        waveTarget = clamp(scrolled / wavePx);
        W_P =
          W_P < 0 || reduced
            ? waveTarget
            : W_P + (waveTarget - W_P) * (1 - Math.exp(-dt * 12));

        const scrollReveal = clamp(W_P / 0.88);
        const elapsed = (now - startClock) * 0.001;
        const restFactor = 1 - smooth(clamp(scrollReveal / 0.45));
        const breath =
          reduced || restReveal <= 0
            ? 0
            : Math.sin(elapsed * 0.95) * 0.011 * restFactor;

        const swayK = 1 - Math.exp(-dt * 4.2);
        sway.x += (sway.tx - sway.x) * swayK;
        sway.y += (sway.ty - sway.y) * swayK;
        const effectiveCenter =
          wavePosition + (sway.x - 0.5) * 0.075 * restFactor;

        const reveal = clamp(
          restReveal + (1 - restReveal) * scrollReveal + breath
        );
        isHeroResting = !reduced && restReveal > 0 && scrollReveal < 0.98;

        waveRef.current?.draw(reveal, effectiveCenter, elapsed, sway.x, sway.y);

        if (heroLayerRef.current) {
          heroLayerRef.current.style.pointerEvents =
            scrollReveal > 0.45 ? "none" : "auto";
          heroLayerRef.current.style.visibility =
            reveal >= 0.995 ? "hidden" : "visible";
        }

        if (domeLayerRef.current) {
          if (reveal <= 0.001) {
            domeLayerRef.current.style.visibility = "hidden";
          } else {
            domeLayerRef.current.style.visibility = "visible";
            if (reveal >= 0.995) {
              domeLayerRef.current.style.clipPath = "none";
              domeLayerRef.current.style.setProperty("-webkit-clip-path", "none");
            } else {
              const curW = pane.clientWidth || W;
              const curH = pane.clientHeight || H;
              const aspectRatio = curH > 0 ? curW / curH : 1.6;
              const poly = buildWaveDomePolygon(reveal, aspectRatio, {
                waveHeight,
                waveWidth,
                wavePosition: effectiveCenter,
                softness,
              });
              domeLayerRef.current.style.clipPath = poly;
              domeLayerRef.current.style.setProperty("-webkit-clip-path", poly);
            }
          }
        }

        target = reduced
          ? scrolled >= wavePx
            ? 1
            : 0
          : clamp((scrolled - wavePx) / cardPx);
      } else {
        target = reduced ? 1 : clamp(scrolled / totalScroll);
      }

      P = P < 0 ? target : P + (target - P) * (1 - Math.exp(-dt * 7));
      pane.style.setProperty("--p", P.toFixed(4));

      const START = 0.04;
      const FLIGHT = n > 1 ? (0.8 - START) / (1 + (n - 1) * 0.32) : 0.76;
      const STEP = FLIGHT * 0.32;
      const pt = clamp(
        (P - (START + FLIGHT * 0.8)) / (0.95 - (START + FLIGHT * 0.8)),
      );
      const pan = overflow * smooth(pt);
      pane.style.setProperty("--pan", pan.toFixed(1));

      let landed = 0;
      els.forEach((el, i) => {
        const g = { x: grid[i].x, y: grid[i].y - pan };
        const s = side[i];
        const run = reduced ? (P > 0 ? 9 : -1) : (P - START - i * STEP) / FLIGHT;
        const t = clamp(run);
        const e = 1 - (1 - t) ** 1.45;
        const u = 1 - e;
        const from = {
          x: g.x + s * W * 0.2,
          y: H / 2 + size.h * 0.75 + H * 0.08,
        };
        const via = { x: g.x + s * W * 0.03, y: g.y + H * 0.3 };
        const x = u * u * from.x + 2 * u * e * via.x + e * e * g.x;
        const y = u * u * from.y + 2 * u * e * via.y + e * e * g.y;
        const z = Math.sin(Math.PI * t) * 140;
        const v = (1 - t) ** 1.5;
        const rx = 28 * v;
        const ry = -s * 62 * v ** 1.3;
        const rz = -s * 58 * v ** 1.2;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
        el.style.visibility = t <= 0 ? "hidden" : "visible";

        const bend = reduced ? 0 : curl * (1 - t) ** 1.2;
        const inner = bend / HALF;
        const outer = (bend * 0.08) / HALF;
        const flat = bend < 0.25;
        (el.children[0] as HTMLElement).style.visibility = flat ? "hidden" : "";
        (el.children[1] as HTMLElement).style.visibility = flat ? "" : "hidden";
        el.style.setProperty("--r", (s < 0 ? inner : outer).toFixed(3));
        el.style.setProperty("--l", (s < 0 ? outer : inner).toFixed(3));
        const face =
          Math.cos((ry * Math.PI) / 180) * Math.cos((rx * Math.PI) / 180);
        el.style.setProperty("--sh", (0.35 * (1 - face * face)).toFixed(3));
        const edge = Math.min(0.32, bend / 320).toFixed(3);
        el.style.setProperty("--edge-r", s < 0 ? edge : "0");
        el.style.setProperty("--edge-l", s < 0 ? "0" : edge);
        el.style.setProperty(
          "--fill",
          (reduced
            ? 0
            : smooth(clamp(t / 0.55)) * (1 - smooth(clamp((run - 0.95) / 0.4)))
          ).toFixed(3),
        );
        landed += smooth(clamp((t - 0.6) / 0.4)) / n;
      });
      pane.style.setProperty("--form", landed.toFixed(3));

      const waveMoving = hasHeroWave && Math.abs(waveTarget - W_P) > 1e-4;
      const moving =
        isHeroResting ||
        waveMoving ||
        Math.abs(target - P) > 1e-4;
      if (visible && moving) raf = requestAnimationFrame(frame);
      else running = false;
    };

    let running = false;
    let visible = true;
    const wake = () => {
      if (running || !visible) return;
      running = true;
      then = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        wake();
      },
      { rootMargin: "100px" },
    );
    io.observe(sec);
    addEventListener("scroll", wake, { passive: true });

    layout();
    const ro = new ResizeObserver(() => {
      layout();
      wake();
    });
    ro.observe(pane);
    wake();

    const onMove = (e: PointerEvent) => {
      const b = pane.getBoundingClientRect();
      sway.tx = clamp((e.clientX - b.left) / Math.max(1, b.width));
      sway.ty = clamp((e.clientY - b.top) / Math.max(1, b.height));
      wake();
    };
    const onLeave = () => {
      sway.tx = 0.5;
      sway.ty = 0.5;
      wake();
    };
    onLeave();
    pane.addEventListener("pointermove", onMove);
    pane.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      removeEventListener("scroll", wake);
      ro.disconnect();
      pane.removeEventListener("pointermove", onMove);
      pane.removeEventListener("pointerleave", onLeave);
    };
  }, [cards.length, hasHeroWave]);

  return (
    <section
      id={id}
      ref={section}
      className={`relative ${className}`}
      style={{ height: `calc(${length + waveLength} * 100svh)` }}
    >
      <div
        ref={panel}
        className="sticky top-0 h-svh overflow-hidden"
        style={
          {
            "--tint": tint,
            "--tint-ink": tintInk,
            "--shade": "#040a26",
            "--radius": `${radius}px`,
            "--p": 0,
            "--form": 0,
            "--pan": 0,
          } as CSSProperties
        }
      >
        {/* Layer 1 (z-0): Pinned Hero — stays completely stationary while scrolled */}
        {heroOverlay && (
          <div ref={heroLayerRef} className="absolute inset-0 z-0">
            {heroOverlay.hero}
          </div>
        )}

        {/* Layer 2 (z-10): Solid #000000 after-scene + headline clipped pixel-for-pixel to the 2D bell curve */}
        <div
          ref={domeLayerRef}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          style={
            heroOverlay
              ? {
                  backgroundColor: heroOverlay.afterColor ?? "#000000",
                  visibility: "hidden",
                }
              : undefined
          }
        >
          {children}
        </div>

        {/* Layer 3 (z-20): Glowing blue WebGL ribbon + curved black inner fade hugging the entire arch */}
        {heroOverlay && (
          <RisingWaveCanvas
            ref={waveRef}
            ribbonMode
            transparentBefore
            gradient={heroOverlay.gradient}
            afterColor={heroOverlay.afterColor ?? "#000000"}
            waveHeight={waveHeight}
            waveWidth={waveWidth}
            wavePosition={wavePosition}
            softness={softness}
            grain={heroOverlay.grain ?? 4}
            className="z-20"
          />
        )}

        {/* Layer 4 (z-30): 3D flying cards (always free of clip-path so preserve-3d stays intact) */}
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 z-30 h-0 w-0 [transform-style:preserve-3d]"
          aria-hidden="true"
        >
          {cards.map((card, i) => (
            <div
              key={i}
              data-card
              className="absolute top-0 left-0 will-change-transform [transform-style:preserve-3d]"
              style={{ visibility: "hidden" }}
            >
              <div
                data-strips
                className="absolute inset-0 [transform-style:preserve-3d]"
              >
                <Strip card={card} side={1} k={0} />
                <Strip card={card} side={-1} k={0} />
              </div>
              <div
                data-flat
                className="absolute inset-0 overflow-hidden"
                style={{ borderRadius: "var(--radius)", visibility: "hidden" }}
              >
                <Face card={card} />
              </div>
            </div>
          ))}
        </div>
        <ul className="sr-only">
          {cards.map((c, i) => (
            <li key={i}>{c.label}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default CardDeal;
