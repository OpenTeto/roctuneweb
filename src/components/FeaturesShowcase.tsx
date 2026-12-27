"use client";

import React, { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  RisingWaveCanvas,
  buildWaveDomePolygon,
  type RisingWaveHandle,
} from "./ui/scroll-gradient-reveal";

export type HeroWaveConfig = {
  /** Pinned hero element kept completely stationary while the rising blue wave passes over it. */
  hero: ReactNode;
  /** Screens of scroll travel for the rising blue wave before features begin. */
  waveLength?: number;
  gradient?: string[];
  afterColor?: string;
  waveHeight?: number;
  waveWidth?: number;
  wavePosition?: number;
  softness?: number;
  grain?: number;
  /** Initial resting reveal (0..0.35) so a single cobalt wave breathes at the bottom of the hero. */
  restReveal?: number;
};

type Props = {
  id?: string;
  heroOverlay: HeroWaveConfig;
  /** Screens of scroll travel for the 4-beat feature showcase after the wave completes. */
  featureLength?: number;
  /** Optional headline layer inside the dome (reads --p for the exact reveal/exit). */
  headline?: ReactNode;
  className?: string;
};

const FEATURES = [
  {
    num: "01",
    title: "Remembers the whole story",
    line: "Long chats stay sharp from the first scene to the hundredth, so characters stop forgetting what just happened.",
    badge: "Scene 94 · Recall active",
    eyebrow: "Long-horizon memory",
  },
  {
    num: "02",
    title: "Knows what changed",
    line: "Made up after a fight or shared a secret? Your story notes stay updated so the character plays along naturally.",
    badge: "Story state · Synced",
    eyebrow: "Living continuity",
  },
  {
    num: "03",
    title: "Your pace, your style",
    line: "Want quick back-and-forth or slower, richer scenes? Change the mood and reply length for each chat anytime.",
    badge: "Pacing · Adaptive",
    eyebrow: "Director's control",
  },
  {
    num: "04",
    title: "Rewrite any moment",
    line: "Do not love a reply? Edit it yourself, guide a fresh take, or split the story into a new branch anytime.",
    badge: "Timeline · 2 branches",
    eyebrow: "Infinite branches",
  },
] as const;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

function MemoryRecallScene() {
  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Earlier memory anchor */}
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
        <div className="mb-2 flex items-center justify-between text-[11px] tracking-[0.04em] text-[#8e8e93]">
          <span className="font-medium uppercase text-[#64b5ff]">Scene 01 · Origin</span>
          <span className="tabular-nums text-white/35">3 hours ago</span>
        </div>
        <p
          style={{ fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif' }}
          className="text-[15px] italic leading-[1.48] text-[#c7c7cc]"
        >
          Sakura tucked the{" "}
          <span className="not-italic rounded bg-[#0a84ff]/20 px-1.5 py-0.5 text-[#93ceff] ring-1 ring-[#0a84ff]/35">
            folded return ticket
          </span>{" "}
          into your coat pocket before the doors slid shut.
        </p>
      </div>

      {/* Subtle cobalt continuity thread */}
      <div className="relative flex items-center justify-center py-1">
        <div className="h-10 w-px bg-gradient-to-b from-[#0a84ff]/25 via-[#0a84ff] to-[#0a84ff]/30" />
        <div className="absolute flex items-center gap-2 rounded-full border border-[#0a84ff]/30 bg-[#050a14] px-3 py-1 text-[11px] font-medium text-[#93ceff] shadow-[0_0_24px_rgba(10,132,255,0.28)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#38a3ff]" />
          93 messages later · recalled automatically
        </div>
      </div>

      {/* Current reply referencing the memory */}
      <div className="space-y-2.5">
        <div className="flex justify-end">
          <div className="max-w-[82%] rounded-[20px] rounded-br-[6px] bg-[#0a84ff] px-4 py-2.5 text-[14px] leading-snug text-white shadow-[0_14px_34px_-12px_rgba(10,132,255,0.7)]">
            I never really planned on getting off at the next stop.
          </div>
        </div>
        <div className="flex justify-start">
          <div className="max-w-[88%] rounded-[20px] rounded-bl-[6px] border border-white/[0.1] bg-[#10131c]/90 px-4 py-3 text-[14px] leading-[1.5] text-[#f5f5f7]">
            <span className="mb-1 block text-[11px] font-medium text-[#64b5ff]">Sakura</span>
            Good. Because you still have that{" "}
            <span className="text-[#93ceff] underline decoration-[#0a84ff]/60 underline-offset-4">
              return ticket
            </span>{" "}
            in your left pocket, don&apos;t you?
          </div>
        </div>
      </div>
    </div>
  );
}

function StoryStateScene() {
  const notes = [
    {
      label: "Relationship",
      before: "Guarded",
      after: "Quiet trust",
      accent: true,
    },
    {
      label: "Shared secret",
      before: "Unspoken",
      after: "Locker 14 key on Platform 4",
      accent: false,
    },
    {
      label: "Active promise",
      before: "—",
      after: "Meet before the 00:15 express",
      accent: false,
    },
  ] as const;

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Trigger moment */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-[0.05em] text-white/40">
          Latest beat
        </span>
        <p
          style={{ fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif' }}
          className="text-[16px] italic leading-[1.45] text-[#e5e5ea]"
        >
          &ldquo;I shouldn&apos;t have walked out on you at the station. Take the key—just in case.&rdquo;
        </p>
      </div>

      {/* Live story notes ledger */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1 text-[11px] text-[#8e8e93]">
          <span className="font-medium uppercase tracking-[0.06em] text-[#64b5ff]">
            Story Notes · Auto-updated
          </span>
          <span className="inline-flex items-center gap-1.5 text-white/45">
            <span className="h-1.5 w-1.5 rounded-full bg-[#30d158]" />
            In sync
          </span>
        </div>

        {notes.map((item) => (
          <div
            key={item.label}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
              item.accent
                ? "border-[#0a84ff]/35 bg-[#0a84ff]/[0.08]"
                : "border-white/[0.07] bg-white/[0.02]"
            }`}
          >
            <div className="min-w-0">
              <span className="block text-[11px] uppercase tracking-[0.04em] text-[#8e8e93]">
                {item.label}
              </span>
              <span className="mt-0.5 block truncate text-[13.5px] font-medium text-[#f5f5f7]">
                {item.after}
              </span>
            </div>
            <span className="shrink-0 rounded-full border border-white/[0.08] bg-black/40 px-2.5 py-0.5 text-[11px] text-[#8e8e93] line-through decoration-white/30">
              {item.before}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PaceStyleScene() {
  const [mode, setMode] = useState<"cinema" | "banter">("cinema");

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Interactive mode pill */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/[0.1] bg-black/60 p-1">
          <button
            type="button"
            onClick={() => setMode("banter")}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors duration-200 ${
              mode === "banter"
                ? "bg-[#0a84ff] text-white shadow-[0_6px_18px_-6px_rgba(10,132,255,0.85)]"
                : "text-[#8e8e93] hover:text-[#f5f5f7]"
            }`}
          >
            Quick banter
          </button>
          <button
            type="button"
            onClick={() => setMode("cinema")}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors duration-200 ${
              mode === "cinema"
                ? "bg-[#0a84ff] text-white shadow-[0_6px_18px_-6px_rgba(10,132,255,0.85)]"
                : "text-[#8e8e93] hover:text-[#f5f5f7]"
            }`}
          >
            Rich cinema
          </button>
        </div>
        <span className="hidden text-[11px] text-white/40 sm:inline">
          Click to preview
        </span>
      </div>

      {/* Live response preview */}
      <div className="flex-1 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 sm:p-5">
        {mode === "banter" ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <div className="rounded-[18px] rounded-br-[5px] bg-[#0a84ff] px-3.5 py-2 text-[13.5px] text-white">
                Still awake?
              </div>
            </div>
            <div className="flex justify-start">
              <div className="rounded-[18px] rounded-bl-[5px] border border-white/[0.1] bg-[#12151f] px-3.5 py-2 text-[13.5px] text-[#f5f5f7]">
                Always, if it&apos;s you. Missed your train again?
              </div>
            </div>
            <div className="flex justify-end">
              <div className="rounded-[18px] rounded-br-[5px] bg-[#0a84ff] px-3.5 py-2 text-[13.5px] text-white">
                Maybe on purpose.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p
              style={{ fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif' }}
              className="text-[15.5px] italic leading-[1.52] text-[#c7c7cc]"
            >
              Rain streaks the carriage window in silver threads. She glances up from her
              collar, a faint smile catching the station neon.
            </p>
            <p className="text-[14.5px] leading-[1.55] text-[#f5f5f7]">
              &ldquo;You keep pretending it&apos;s coincidence,&rdquo; she says softly,
              sliding the warm coffee cup across the table. &ldquo;Sit down before we pull
              out of the city.&rdquo;
            </p>
          </div>
        )}
      </div>

      {/* Pacing telemetry bars */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#8e8e93]">
            <span>Reply length</span>
            <span className="text-[#f5f5f7]">{mode === "cinema" ? "Lush" : "Snappy"}</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full origin-left rounded-full bg-[#0a84ff] transition-transform duration-300"
              style={{ transform: `scaleX(${mode === "cinema" ? 0.88 : 0.32})` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#8e8e93]">
            <span>Atmosphere</span>
            <span className="text-[#f5f5f7]">{mode === "cinema" ? "Deep" : "Direct"}</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full origin-left rounded-full bg-[#64b5ff] transition-transform duration-300"
              style={{ transform: `scaleX(${mode === "cinema" ? 0.94 : 0.42})` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function RewriteBranchScene() {
  const [branch, setBranch] = useState<"a" | "b">("b");

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Shared parent moment */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-[0.05em] text-white/40">
          Turning point · Message 42
        </span>
        <p
          style={{ fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif' }}
          className="text-[15.5px] italic leading-[1.45] text-[#d4d4d8]"
        >
          She reaches for the carriage door handle, hesitating for half a heartbeat.
        </p>
      </div>

      {/* Branch connector */}
      <div className="flex items-center justify-center">
        <svg
          width="240"
          height="26"
          viewBox="0 0 240 26"
          fill="none"
          aria-hidden="true"
          className="w-full max-w-[260px]"
        >
          <path
            d="M120 0 C120 14, 52 10, 52 26"
            stroke={branch === "a" ? "#0a84ff" : "rgba(255,255,255,0.18)"}
            strokeWidth="1.5"
          />
          <path
            d="M120 0 C120 14, 188 10, 188 26"
            stroke={branch === "b" ? "#0a84ff" : "rgba(255,255,255,0.18)"}
            strokeWidth="1.5"
          />
          <circle cx="120" cy="3" r="2.5" fill="#64b5ff" />
        </svg>
      </div>

      {/* Two selectable branches */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setBranch("a")}
          className={`cursor-pointer rounded-2xl border p-3.5 text-left transition-colors duration-200 ${
            branch === "a"
              ? "border-[#0a84ff]/55 bg-[#0a84ff]/[0.1] shadow-[0_0_28px_-10px_rgba(10,132,255,0.55)]"
              : "border-white/[0.07] bg-white/[0.02] opacity-60 hover:opacity-85"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#8e8e93]">
              Branch A · Original
            </span>
            {branch === "a" && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#0a84ff]" />
            )}
          </div>
          <p className="text-[13.5px] leading-[1.45] text-[#e5e5ea]">
            Let her step onto the wet platform and watch the tail lights fade into the fog.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setBranch("b")}
          className={`cursor-pointer rounded-2xl border p-3.5 text-left transition-colors duration-200 ${
            branch === "b"
              ? "border-[#0a84ff]/55 bg-[#0a84ff]/[0.1] shadow-[0_0_28px_-10px_rgba(10,132,255,0.55)]"
              : "border-white/[0.07] bg-white/[0.02] opacity-60 hover:opacity-85"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#64b5ff]">
              Branch B · Rewrite
            </span>
            {branch === "b" && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#0a84ff]" />
            )}
          </div>
          <p className="text-[13.5px] leading-[1.45] text-[#f5f5f7]">
            Catch her sleeve gently. &ldquo;Stay for one more stop—I owe you the real answer.&rdquo;
          </p>
        </button>
      </div>
    </div>
  );
}

const SCENES = [
  MemoryRecallScene,
  StoryStateScene,
  PaceStyleScene,
  RewriteBranchScene,
] as const;

export function FeaturesShowcase({
  id = "overview",
  heroOverlay,
  featureLength = 2.4,
  headline,
  className = "",
}: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const heroLayerRef = useRef<HTMLDivElement>(null);
  const domeLayerRef = useRef<HTMLDivElement>(null);
  const showcaseLayerRef = useRef<HTMLDivElement>(null);
  const progressLineRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<RisingWaveHandle>(null);

  const [activeIndex, setActiveIndex] = useState(0);

  const waveLength = heroOverlay.waveLength ?? 1.25;
  const waveHeight = heroOverlay.waveHeight ?? 0.54;
  const waveWidth = heroOverlay.waveWidth ?? 0.36;
  const wavePosition = heroOverlay.wavePosition ?? 0.5;
  const softness = heroOverlay.softness ?? 0.44;
  const restReveal = clamp(heroOverlay.restReveal ?? 0.19, 0, 0.35);

  const settings = useRef({
    waveLength,
    featureLength,
    waveHeight,
    waveWidth,
    wavePosition,
    softness,
    restReveal,
  });

  useEffect(() => {
    settings.current = {
      waveLength,
      featureLength,
      waveHeight,
      waveWidth,
      wavePosition,
      softness,
      restReveal,
    };
  });

  useEffect(() => {
    const sec = sectionRef.current;
    const pane = panelRef.current;
    if (!sec || !pane) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let then = performance.now();
    const startClock = then;
    let P = -1;
    let W_P = -1;
    let W = pane.clientWidth;
    let H = pane.clientHeight;
    const sway = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    let lastPStr = "";
    let lastClipReveal = -1;
    let lastClipCenter = -1;
    let domeClipNone = false;
    let heroHidden = false;
    let heroPointerNone = false;
    let lastActive = 0;
    let showcaseInteractive = false;

    const syncSize = () => {
      W = pane.clientWidth;
      H = pane.clientHeight;
      const { waveLength: wl, featureLength: fl } = settings.current;
      sec.style.height = `calc(${wl + fl} * 100svh)`;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - then) / 1000);
      then = now;
      const {
        waveLength: wl,
        waveHeight: wh,
        waveWidth: ww,
        wavePosition: wp,
        softness: soft,
        restReveal: rr,
      } = settings.current;

      const rect = sec.getBoundingClientRect();
      const totalScroll = Math.max(1, rect.height - H);
      const scrolled = -rect.top;

      const wavePx = Math.max(1, wl * H);
      const featurePx = Math.max(1, totalScroll - wavePx);
      const waveTarget = clamp(scrolled / wavePx);

      W_P =
        W_P < 0 || reduced
          ? waveTarget
          : W_P + (waveTarget - W_P) * (1 - Math.exp(-dt * 12));

      const scrollReveal = clamp(W_P / 0.88);
      const elapsed = (now - startClock) * 0.001;
      const restFactor = 1 - smooth(clamp(scrollReveal / 0.45));
      const breath =
        reduced || rr <= 0 ? 0 : Math.sin(elapsed * 0.95) * 0.011 * restFactor;

      const swayK = 1 - Math.exp(-dt * 4.2);
      sway.x += (sway.tx - sway.x) * swayK;
      sway.y += (sway.ty - sway.y) * swayK;
      const effectiveCenter = wp + (sway.x - 0.5) * 0.075 * restFactor;

      const reveal = clamp(rr + (1 - rr) * scrollReveal + breath);
      const isHeroResting = !reduced && rr > 0 && scrollReveal < 0.98;

      waveRef.current?.draw(reveal, effectiveCenter, elapsed, sway.x, sway.y);

      if (heroLayerRef.current) {
        const nextPointerNone = scrollReveal > 0.45;
        if (nextPointerNone !== heroPointerNone) {
          heroPointerNone = nextPointerNone;
          heroLayerRef.current.style.pointerEvents = nextPointerNone ? "none" : "auto";
        }
        const nextHeroHidden = reveal >= 0.995;
        if (nextHeroHidden !== heroHidden) {
          heroHidden = nextHeroHidden;
          heroLayerRef.current.style.visibility = nextHeroHidden ? "hidden" : "visible";
        }
      }

      if (domeLayerRef.current) {
        if (reveal <= 0.001) {
          if (domeLayerRef.current.style.visibility !== "hidden") {
            domeLayerRef.current.style.visibility = "hidden";
          }
        } else {
          if (domeLayerRef.current.style.visibility !== "visible") {
            domeLayerRef.current.style.visibility = "visible";
          }
          if (reveal >= 0.995) {
            if (!domeClipNone) {
              domeClipNone = true;
              domeLayerRef.current.style.clipPath = "none";
              domeLayerRef.current.style.setProperty("-webkit-clip-path", "none");
            }
          } else {
            domeClipNone = false;
            if (
              Math.abs(reveal - lastClipReveal) > 0.0008 ||
              Math.abs(effectiveCenter - lastClipCenter) > 0.0008
            ) {
              lastClipReveal = reveal;
              lastClipCenter = effectiveCenter;
              const aspectRatio = H > 0 ? W / H : 1.6;
              const poly = buildWaveDomePolygon(reveal, aspectRatio, {
                waveHeight: wh,
                waveWidth: ww,
                wavePosition: effectiveCenter,
                softness: soft,
              });
              domeLayerRef.current.style.clipPath = poly;
              domeLayerRef.current.style.setProperty("-webkit-clip-path", poly);
            }
          }
        }
      }

      const target = reduced
        ? scrolled >= wavePx
          ? 1
          : 0
        : clamp((scrolled - wavePx) / featurePx);

      P = P < 0 ? target : P + (target - P) * (1 - Math.exp(-dt * 8.5));
      const pStr = P.toFixed(4);
      if (pStr !== lastPStr) {
        lastPStr = pStr;
        pane.style.setProperty("--p", pStr);
      }

      // Smoothly bring the feature stage in right as the intro headline exits (P: 0.06 -> 0.16)
      const stageIn = reduced ? (P > 0.02 ? 1 : 0) : smooth(clamp((P - 0.06) / 0.11));
      if (showcaseLayerRef.current) {
        showcaseLayerRef.current.style.opacity = stageIn.toFixed(3);
        showcaseLayerRef.current.style.transform = `translate3d(0, ${((1 - stageIn) * 32).toFixed(1)}px, 0)`;
        const nextInteractive = stageIn > 0.55;
        if (nextInteractive !== showcaseInteractive) {
          showcaseInteractive = nextInteractive;
          showcaseLayerRef.current.style.pointerEvents = nextInteractive ? "auto" : "none";
        }
      }

      // Map feature progress (0.14 -> 0.94) across the 4 editorial beats
      const featProgress = clamp((P - 0.14) / 0.8);
      if (progressLineRef.current) {
        progressLineRef.current.style.transform = `scaleY(${Math.max(0.08, featProgress).toFixed(4)})`;
      }

      const nextActive = Math.min(3, Math.floor(featProgress * 4));
      if (nextActive !== lastActive) {
        lastActive = nextActive;
        setActiveIndex(nextActive);
      }

      const waveMoving = Math.abs(waveTarget - W_P) > 1e-4;
      const moving = isHeroResting || waveMoving || Math.abs(target - P) > 1e-4;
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
      ([entry]) => {
        visible = entry.isIntersecting;
        wake();
      },
      { rootMargin: "100px" }
    );
    io.observe(sec);
    addEventListener("scroll", wake, { passive: true });

    syncSize();
    const ro = new ResizeObserver(() => {
      syncSize();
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
  }, []);

  const jumpToFeature = (idx: number) => {
    const sec = sectionRef.current;
    const pane = panelRef.current;
    if (!sec || !pane) return;
    const H = pane.clientHeight || window.innerHeight;
    const totalScroll = Math.max(1, sec.offsetHeight - H);
    const wavePx = settings.current.waveLength * H;
    const featurePx = Math.max(1, totalScroll - wavePx);
    // Land cleanly inside the chosen beat's progress band (0.14..0.94)
    const targetP = 0.14 + ((idx + 0.35) / 4) * 0.8;
    const top = sec.offsetTop + wavePx + targetP * featurePx;
    window.scrollTo({ top, behavior: "smooth" });
  };

  const activeFeature = FEATURES[activeIndex];

  return (
    <section
      id={id}
      ref={sectionRef}
      aria-label="Core story features"
      className={`relative ${className}`}
      style={{ height: `calc(${waveLength + featureLength} * 100svh)` }}
    >
      <div
        ref={panelRef}
        className="sticky top-0 h-svh overflow-hidden"
        style={{ "--p": 0 } as CSSProperties}
      >
        {/* Layer 1 (z-0): Pinned Hero — stays stationary while the blue wave rises */}
        <div ref={heroLayerRef} className="absolute inset-0 z-0">
          {heroOverlay.hero}
        </div>

        {/* Layer 2 (z-10): Solid #000000 dome + headline clipped pixel-for-pixel to the wave curve */}
        <div
          ref={domeLayerRef}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          style={{
            backgroundColor: heroOverlay.afterColor ?? "#000000",
            visibility: "hidden",
          }}
        >
          {headline}

          {/* Editorial Split-Stage Features (replaces 3D cards) */}
          <div
            ref={showcaseLayerRef}
            style={{ opacity: 0, pointerEvents: "none" }}
            className="absolute inset-0 flex items-center justify-center px-5 py-10 will-change-transform sm:px-10 lg:px-14"
          >
            <div className="mx-auto grid w-full max-w-[1220px] grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
              {/* Left Column: 01–04 Editorial Index */}
              <div className="lg:col-span-5">
                <div className="mb-5 flex items-center justify-between lg:mb-8">
                  <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#64b5ff]">
                    Built for long stories
                  </span>
                  <span className="tabular-nums text-[12px] text-white/40">
                    {activeFeature.num} / 04
                  </span>
                </div>

                {/* Desktop vertical list with cobalt hairline track */}
                <div className="relative hidden pl-6 lg:block">
                  <div
                    aria-hidden="true"
                    className="absolute top-1 bottom-1 left-0 w-px bg-white/[0.1]"
                  >
                    <div
                      ref={progressLineRef}
                      className="h-full w-full origin-top bg-[#0a84ff] shadow-[0_0_12px_rgba(10,132,255,0.85)]"
                      style={{ transform: "scaleY(0.08)" }}
                    />
                  </div>

                  <div className="space-y-6">
                    {FEATURES.map((feat, idx) => {
                      const active = idx === activeIndex;
                      return (
                        <button
                          key={feat.num}
                          type="button"
                          onClick={() => jumpToFeature(idx)}
                          className={`group block w-full cursor-pointer text-left transition-opacity duration-300 ${
                            active ? "opacity-100" : "opacity-35 hover:opacity-70"
                          }`}
                        >
                          <div className="flex items-baseline gap-3">
                            <span
                              className={`tabular-nums text-[11px] font-medium transition-colors duration-300 ${
                                active ? "text-[#64b5ff]" : "text-white/45"
                              }`}
                            >
                              {feat.num}
                            </span>
                            <h3
                              style={{
                                fontFamily:
                                  '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                              }}
                              className="text-[clamp(1.35rem,2vw,1.75rem)] font-medium leading-[1.15] tracking-[-0.025em] text-[#f5f5f7]"
                            >
                              {feat.title}
                            </h3>
                          </div>
                          <div
                            className="grid transition-[grid-template-rows,opacity] duration-300 ease-out"
                            style={{
                              gridTemplateRows: active ? "1fr" : "0fr",
                              opacity: active ? 1 : 0,
                            }}
                          >
                            <div className="overflow-hidden">
                              <p className="mt-2.5 pl-6 text-[14.5px] leading-[1.55] text-[#9a9aa2]">
                                {feat.line}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mobile compact beat switcher + active copy */}
                <div className="lg:hidden">
                  <div className="mb-4 flex items-center gap-2">
                    {FEATURES.map((feat, idx) => {
                      const active = idx === activeIndex;
                      return (
                        <button
                          key={feat.num}
                          type="button"
                          onClick={() => jumpToFeature(idx)}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                            active
                              ? "border-[#0a84ff]/60 bg-[#0a84ff]/15 text-[#93ceff]"
                              : "border-white/[0.1] bg-white/[0.03] text-white/45"
                          }`}
                        >
                          {feat.num}
                        </button>
                      );
                    })}
                  </div>
                  <h3
                    style={{
                      fontFamily:
                        '"Orbit Newsreader", var(--font-serif), Georgia, serif',
                    }}
                    className="text-[clamp(1.6rem,6vw,2.1rem)] font-medium leading-[1.1] tracking-[-0.025em] text-[#f5f5f7]"
                  >
                    {activeFeature.title}
                  </h3>
                  <p className="mt-2 text-[14px] leading-[1.5] text-[#9a9aa2]">
                    {activeFeature.line}
                  </p>
                </div>
              </div>

              {/* Right Column: Obsidian Live Story Stage */}
              <div className="lg:col-span-7">
                <div className="relative overflow-hidden rounded-[28px] border border-white/[0.09] bg-[#07090f] p-5 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.95)] sm:p-7">
                  {/* Ambient cobalt glow that subtly breathes behind the live scene */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full opacity-55 transition-transform duration-700"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(10,132,255,0.22) 0%, rgba(10,132,255,0) 70%)",
                      transform: `translate3d(${(activeIndex - 1.5) * -18}px, ${(activeIndex % 2) * 14}px, 0)`,
                    }}
                  />

                  {/* Minimal cinema stage header */}
                  <div className="relative z-10 mb-5 flex items-center justify-between border-b border-white/[0.07] pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-[#0a84ff] shadow-[0_0_10px_#0a84ff]" />
                      <span className="text-[12px] font-medium text-[#e5e5ea]">
                        {activeFeature.eyebrow}
                      </span>
                    </div>
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#8e8e93]">
                      {activeFeature.badge}
                    </span>
                  </div>

                  {/* Crossfading 4 scenes (GPU opacity + translate3d only) */}
                  <div className="relative z-10 min-h-[300px] sm:min-h-[340px]">
                    {SCENES.map((SceneComponent, idx) => {
                      const active = idx === activeIndex;
                      return (
                        <div
                          key={FEATURES[idx].num}
                          aria-hidden={!active}
                          className={`transition-[opacity,transform] duration-300 ease-out ${
                            active
                              ? "relative opacity-100 translate-y-0 pointer-events-auto"
                              : "pointer-events-none absolute inset-0 opacity-0 translate-y-3"
                          }`}
                        >
                          <SceneComponent />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Layer 3 (z-20): Glowing blue WebGL ribbon + curved black inner fade */}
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
      </div>
    </section>
  );
}
