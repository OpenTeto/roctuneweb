"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { buildWaveDomePolygon } from "./ui/scroll-gradient-reveal";
import {
  StoryLightFieldCanvas,
  type StoryLightStateRef,
} from "./StoryLightFieldCanvas";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// Smooth zero-jerk launch with a long, velvety slow-motion ease-out landing
const easeOutSilk = (a: number, b: number, v: number) => {
  const s = smooth(a, b, v);
  return 1 - Math.pow(1 - s, 2.2);
};

const SERIF_FONT = '"Orbit Newsreader", var(--font-serif), Georgia, serif';
const SANS_FONT = '"Orbit Inter", Inter, system-ui, -apple-system, sans-serif';

interface StoryBeat {
  num: string;
  lead: string;
  italic: string;
  body: string;
}

const STORY_BEATS: StoryBeat[] = [
  {
    num: "01",
    lead: "Remembers",
    italic: "the whole story.",
    body: "Long chats stay sharp from the first scene to the hundredth, so characters stop forgetting what just happened.",
  },
  {
    num: "02",
    lead: "Knows",
    italic: "what changed.",
    body: "Made up after a fight or shared a secret? Your story notes stay updated so the character plays along naturally.",
  },
  {
    num: "03",
    lead: "Your pace,",
    italic: "your style.",
    body: "Want quick back-and-forth or slower, richer scenes? Change the mood and reply length for each chat anytime.",
  },
  {
    num: "04",
    lead: "Rewrite",
    italic: "any moment.",
    body: "Do not love a reply? Edit it yourself, guide a fresh take, or split the story into a new branch anytime.",
  },
];

export function WaveStoryCinema({
  hero,
  waveHeight = 0.54,
  waveWidth = 0.36,
  wavePosition = 0.5,
  softness = 0.44,
  restReveal = 0.145,
  grain = 5,
  gradient = ["#10192d", "#1c3d7a", "#0a84ff", "#0c1d3d", "#000000"],
  afterColor = "#000000",
}: {
  hero: ReactNode;
  waveHeight?: number;
  waveWidth?: number;
  wavePosition?: number;
  softness?: number;
  restReveal?: number;
  grain?: number;
  gradient?: string[];
  afterColor?: string;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const heroLayerRef = useRef<HTMLDivElement>(null);
  const blackDomeRef = useRef<HTMLDivElement>(null);
  const contentLayerRef = useRef<HTMLDivElement>(null);

  const introRef = useRef<HTMLDivElement>(null);
  const beatRefs = useRef<(HTMLDivElement | null)[]>([]);
  const wordRefs = useRef<(HTMLSpanElement | null)[][]>(
    STORY_BEATS.map(() => [])
  );
  const railWrapRef = useRef<HTMLDivElement>(null);
  const railFillRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const railCounterRef = useRef<HTMLSpanElement>(null);

  const lightStateRef = useRef<StoryLightStateRef>({
    reveal: restReveal,
    center: wavePosition,
    stage: 0,
    morph: 0,
    intensity: 1,
    velocity: 0,
    mx: 0.5,
    my: 0.5,
  });
  const unlockScrollRef = useRef<(() => void) | null>(null);
  const shadersReadyRef = useRef(false);

  const handleShadersReady = useCallback(() => {
    shadersReadyRef.current = true;
    unlockScrollRef.current?.();
  }, []);

  // Physically lock scrolling at the compositor level (overflow:hidden + scrollbar-gutter:stable
  // + capture-phase event swallow + scrollY pin at 0) while WebGL shaders finish compiling,
  // preventing both scrollbar/wheel scrolling and any post-unlock scroll teleport.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (shadersReadyRef.current || window.scrollY > 40) {
      root.classList.remove("norys-scroll-lock");
      return;
    }
    let locked = true;
    root.classList.add("norys-scroll-lock");
    if (window.scrollY !== 0) window.scrollTo(0, 0);

    const blockEvent = (e: Event) => {
      if (!locked) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const blockKeys = (e: KeyboardEvent) => {
      if (!locked) return;
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "PageDown" ||
        e.key === "PageUp" ||
        e.key === " " ||
        e.key === "End" ||
        e.key === "Home"
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const pinTop = () => {
      if (locked && window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const unlock = () => {
      if (!locked) return;
      locked = false;
      window.scrollTo(0, 0);
      root.classList.remove("norys-scroll-lock");
      window.removeEventListener("wheel", blockEvent, true);
      window.removeEventListener("touchmove", blockEvent, true);
      window.removeEventListener("keydown", blockKeys, true);
      window.removeEventListener("scroll", pinTop, true);
      window.clearTimeout(safetyTimer);
    };
    unlockScrollRef.current = unlock;

    window.addEventListener("wheel", blockEvent, { passive: false, capture: true });
    window.addEventListener("touchmove", blockEvent, { passive: false, capture: true });
    window.addEventListener("keydown", blockKeys, { passive: false, capture: true });
    window.addEventListener("scroll", pinTop, { passive: true, capture: true });
    const safetyTimer = window.setTimeout(unlock, 1800);

    return () => {
      unlock();
      unlockScrollRef.current = null;
    };
  }, []);

  useEffect(() => {
    const sec = sectionRef.current;
    const pane = panelRef.current;
    if (!sec || !pane) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let running = false;
    let visible = true;
    let then = performance.now();
    const startClock = then;

    // Smoothed global scroll progress 0..1 across the entire 960svh journey
    let P = -1;
    let smoothVel = 0;
    let W = pane.clientWidth || window.innerWidth;
    let H = pane.clientHeight || window.innerHeight;
    let secTop = 0;
    let secHeight = 1;
    const measureSection = () => {
      const r = sec.getBoundingClientRect();
      secTop = r.top + window.scrollY;
      secHeight = Math.max(1, r.height);
    };
    measureSection();

    let lastClipReveal = -1;
    let lastClipCenter = -1;
    let domeClipNone = false;
    let lastCounter = "";
    let lastHeroFade = -1;
    let lastIntroExit = -1;
    let railWasHidden = false;
    const beatWasHidden = STORY_BEATS.map(() => false);
    const lastLitWindow = STORY_BEATS.map(() => -1);
    const sway = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    // Generous cinema scroll timeline across 1210svh desktop / 780svh mobile (~90% tighter cadence):
    //   0.000 -> 0.072 : Single-canvas Hero blue wave rises smoothly to PEAK_REVEAL (0.48) (~80svh) with zero top stall
    //   0.072 -> 0.205 : Immediately upon reaching peak, that exact blue line curls smoothly into the Memory Halo (~148svh)
    //   0.205 -> 1.000 : 4 unhurried chapters (~220svh each); morph spans ~114svh AFTER all words finish lighting
    const PEAK_REVEAL = 0.48;
    const MORPH_START = 0.072;
    const BEATS_START = 0.205;

    const frame = (now: number) => {
      if (document.hidden) {
        running = false;
        return;
      }
      const dt = Math.min(0.05, (now - then) / 1000);
      then = now;

      const totalScroll = Math.max(1, secHeight - H);
      const target = clamp((window.scrollY - secTop) / totalScroll);
      const lerpRate = W < 640 ? 9.5 : 5.2;

      const prevP = P < 0 ? target : P;
      P =
        P < 0 || reduced
          ? target
          : P + (target - P) * (1 - Math.exp(-dt * lerpRate));

      const instVel = clamp((Math.abs(P - prevP) / Math.max(0.008, dt)) * 2.2);
      smoothVel += (instVel - smoothVel) * (1 - Math.exp(-dt * 4.5));

      const elapsed = (now - startClock) * 0.001;
      const swayK = 1 - Math.exp(-dt * 4.0);
      sway.x += (sway.tx - sway.x) * swayK;
      sway.y += (sway.ty - sway.y) * swayK;

      // 1) Hero -> Rising Blue Wave rising cleanly to PEAK_REVEAL (0.48) inside the single WebGL canvas
      const scrollReveal = clamp(P / MORPH_START);
      const restFactor = 1 - smooth(0, 0.45, scrollReveal);
      const breath =
        reduced || restReveal <= 0
          ? 0
          : Math.sin(elapsed * 0.95) * 0.008 * restFactor;
      const effectiveCenter = wavePosition + (sway.x - 0.5) * 0.075 * restFactor;
      const reveal = clamp(
        restReveal + (PEAK_REVEAL - restReveal) * smooth(0, 1, scrollReveal) + breath
      );

      // Hero gracefully dissolves into pure black before MORPH_START so blackDomeRef can unclip invisibly
      const heroFade = 1 - smooth(0.012, MORPH_START - 0.008, P);
      if (heroLayerRef.current && Math.abs(heroFade - lastHeroFade) > 0.0005) {
        lastHeroFade = heroFade;
        const heroY = reduced ? 0 : -(1 - heroFade) * 32;
        const heroScale = reduced ? 1 : 1 - (1 - heroFade) * 0.024;
        heroLayerRef.current.style.opacity = heroFade.toFixed(4);
        heroLayerRef.current.style.transform = `translate3d(0, ${heroY.toFixed(1)}px, 0) scale(${heroScale.toFixed(4)})`;
        heroLayerRef.current.style.pointerEvents =
          scrollReveal > 0.35 ? "none" : "auto";
        heroLayerRef.current.style.visibility =
          heroFade <= 0.004 ? "hidden" : "visible";
      }

      // Sync dome clip-path on blackDomeRef (z-10, beneath the feathered WebGL blue wave so
      // "Four things that keep a story moving." emerges with a soft black fade-out instead of a hard cut)
      const unclipDome = P >= MORPH_START - 0.006;
      const domeEl = blackDomeRef.current;
      if (domeEl) {
        if (reveal <= 0.001) {
          domeEl.style.visibility = "hidden";
        } else {
          domeEl.style.visibility = "visible";
          if (unclipDome) {
            if (!domeClipNone) {
              domeClipNone = true;
              domeEl.style.clipPath = "none";
              domeEl.style.setProperty("-webkit-clip-path", "none");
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
                waveHeight,
                waveWidth,
                wavePosition: effectiveCenter,
                softness,
              });
              domeEl.style.clipPath = poly;
              domeEl.style.setProperty("-webkit-clip-path", poly);
            }
          }
        }
      }

      // 2) "Four things that keep a story moving." rests inside the dome, then lifts away as the ring locks shut
      const introExit = smooth(0.145, BEATS_START - 0.008, P);
      if (introRef.current && Math.abs(introExit - lastIntroExit) > 0.0005) {
        lastIntroExit = introExit;
        const introOpacity = 1 - introExit;
        const introY = reduced ? 0 : -introExit * 54;
        const introScale = reduced ? 1 : 1 - introExit * 0.04;
        introRef.current.style.opacity = introOpacity.toFixed(4);
        introRef.current.style.transform = `translate3d(0, ${introY.toFixed(1)}px, 0) scale(${introScale.toFixed(4)})`;
        introRef.current.style.visibility =
          introOpacity <= 0.004 ? "hidden" : "visible";
      }

      // 3) Single-canvas continuous Hero Wave -> Curling Ring -> 4-chapter physical morph choreography
      const rawBeat = clamp((P - BEATS_START) / (1 - BEATS_START)) * 4;
      const genesisMorph = reduced ? 1 : easeOutSilk(MORPH_START, BEATS_START, P);
      const railIntensity = smooth(BEATS_START - 0.015, BEATS_START + 0.03, P);

      // Hold current feature sculpture 100% locked until all words finish lighting (local 0.46),
      // then glide slowly into the next feature across 0.48..1.0 (~122svh) with a velvety ease-out landing
      const stageBase = Math.min(3, Math.floor(rawBeat));
      const stageFrac = rawBeat - stageBase;
      const morphedStage =
        stageBase >= 3 ? 3 : stageBase + easeOutSilk(0.48, 1.0, stageFrac);

      lightStateRef.current.reveal = reveal;
      lightStateRef.current.center = effectiveCenter;
      lightStateRef.current.stage = morphedStage;
      lightStateRef.current.morph = genesisMorph;
      lightStateRef.current.intensity = 1;
      lightStateRef.current.velocity = reduced ? 0 : smoothVel;
      lightStateRef.current.mx = sway.x;
      lightStateRef.current.my = sway.y;

      let activeChapterIdx = 0;

      STORY_BEATS.forEach((_, i) => {
        const el = beatRefs.current[i];
        const words = wordRefs.current[i] ?? [];
        const fillEl = railFillRefs.current[i];

        const local = rawBeat - i;
        const isLast = i === STORY_BEATS.length - 1;

        const enter = smooth(0.0, 0.16, local);
        const exit = isLast ? 0 : smooth(0.68, 0.96, local);
        const opacity = clamp(enter * (1 - exit));

        if (local >= 0.0 && (local < 1.0 || isLast)) {
          activeChapterIdx = i;
        }

        const isHidden = opacity <= 0.004;
        if (el) {
          if (isHidden) {
            if (!beatWasHidden[i]) {
              beatWasHidden[i] = true;
              el.style.opacity = "0";
              el.style.visibility = "hidden";
              el.style.filter = "none";
            }
          } else {
            beatWasHidden[i] = false;
            const yIn = (1 - enter) * 44;
            const yOut = -exit * 44;
            const y = reduced ? 0 : yIn + yOut;
            const scale = reduced ? 1 : 0.965 + enter * 0.035 - exit * 0.025;

            el.style.opacity = opacity.toFixed(4);
            el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
            el.style.visibility = "visible";
          }
        }

        // Reading-order word-by-word scroll illumination (completes 100% at local = 0.46 before next morph starts)
        const wordCount = words.length;
        if (wordCount > 0 && !isHidden) {
          const litWindow = clamp((local - 0.10) / 0.36);
          if (Math.abs(litWindow - lastLitWindow[i]) > 0.001) {
            lastLitWindow[i] = litWindow;
            for (let w = 0; w < wordCount; w++) {
              const span = words[w];
              if (!span) continue;
              const start = (w / wordCount) * 0.76;
              const end = start + 0.24;
              const wLit = reduced ? 1 : smooth(start, end, litWindow);
              span.style.opacity = (0.48 + wLit * 0.52).toFixed(3);
            }
          }
        }

        if (fillEl && railIntensity > 0.004) {
          const segFill = clamp(local);
          fillEl.style.transform = `scaleX(${segFill.toFixed(4)})`;
        }
      });

      if (railWrapRef.current) {
        const rHidden = railIntensity <= 0.004;
        if (rHidden) {
          if (!railWasHidden) {
            railWasHidden = true;
            railWrapRef.current.style.opacity = "0";
            railWrapRef.current.style.visibility = "hidden";
          }
        } else {
          railWasHidden = false;
          railWrapRef.current.style.opacity = railIntensity.toFixed(4);
          railWrapRef.current.style.visibility = "visible";
        }
      }

      if (railCounterRef.current) {
        const nextCounter = `0${activeChapterIdx + 1}`;
        if (nextCounter !== lastCounter) {
          lastCounter = nextCounter;
          railCounterRef.current.textContent = nextCounter;
        }
      }


      const isHeroResting = !reduced && restReveal > 0 && scrollReveal < 0.98;
      const scrollMoving = Math.abs(target - P) > 1e-4;
      const swayMoving =
        Math.abs(sway.tx - sway.x) + Math.abs(sway.ty - sway.y) > 0.002;

      if (visible && (isHeroResting || scrollMoving || swayMoving)) {
        raf = requestAnimationFrame(frame);
      } else {
        running = false;
      }
    };

    const wake = () => {
      if (running || !visible || document.hidden) return;
      running = true;
      then = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden && running) {
        cancelAnimationFrame(raf);
        running = false;
      } else if (!document.hidden && visible) {
        wake();
      }
    };

    const ro = new ResizeObserver(() => {
      W = pane.clientWidth || window.innerWidth;
      H = pane.clientHeight || window.innerHeight;
      measureSection();
      wake();
    });
    ro.observe(pane);

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          measureSection();
          wake();
        }
      },
      { rootMargin: "120px" }
    );
    io.observe(sec);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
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

    window.addEventListener("scroll", wake, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    pane.addEventListener("pointermove", onMove);
    pane.addEventListener("pointerleave", onLeave);
    wake();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", wake);
      document.removeEventListener("visibilitychange", onVisibility);
      pane.removeEventListener("pointermove", onMove);
      pane.removeEventListener("pointerleave", onLeave);
    };
  }, [waveHeight, waveWidth, wavePosition, softness, restReveal]);

  return (
    <section
      id="overview"
      ref={sectionRef}
      aria-label="Four things that keep a story moving"
      style={{ fontFamily: SANS_FONT }}
      className="relative h-[780svh] sm:h-[1210svh] w-full bg-[#000000] text-[#f5f5f7] selection:bg-[#0a84ff]/30"
    >
      <div
        ref={panelRef}
        className="sticky top-0 h-svh w-full overflow-hidden"
      >
        {/* Layer 1 (z-0): Pinned Hero — completely stationary until the blue wave sweeps over it */}
        <div ref={heroLayerRef} className="absolute inset-0 z-0">
          {hero}
        </div>

        {/* Layer 2 (z-10): Pure #000000 clipped dome + opening headline beneath the feathered WebGL blue wave */}
        <div
          ref={blackDomeRef}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          style={{ backgroundColor: afterColor, visibility: "hidden" }}
        >
          {/* "Four things..." opening headline emerges softly through the feathered black edge of the blue wave */}
          <div
            ref={introRef}
            className="absolute inset-0 flex items-center justify-center px-6 text-center will-change-transform"
          >
            <h2
              style={{ fontFamily: SERIF_FONT }}
              className="relative z-10 text-[clamp(1.95rem,8.4vw,2.6rem)] sm:text-[clamp(2.35rem,5.6vw,4.5rem)] font-medium leading-[1.04] sm:leading-[1.03] tracking-[-0.032em] text-[#f5f5f7] text-balance"
            >
              <span className="block">Four things that keep</span>
              <span className="block italic font-normal text-[#8e8e93]">
                a story moving.
              </span>
            </h2>
          </div>
        </div>

        {/* Layer 3 (z-20): ONE unified 60fps WebGL canvas (Hero wave -> Circle -> Horizons -> Silk -> Branches) */}
        <StoryLightFieldCanvas
          stateRef={lightStateRef}
          onReady={handleShadersReady}
          className="z-20"
        />

        {/* Layer 4 (z-30): 4 story beats & bottom progress rail floating crisply above the blue light */}
        <div
          ref={contentLayerRef}
          className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
        >

          {/* 4 Pure Scroll-Driven Cinema Chapters (ZERO boxes, ZERO cards, ZERO clicks) */}
          {STORY_BEATS.map((beat, idx) => (
            <div
              key={beat.num}
              ref={(el) => {
                beatRefs.current[idx] = el;
              }}
              style={{ opacity: 0, visibility: "hidden" }}
              className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center will-change-transform"
            >
              <h3
                style={{
                  fontFamily: SERIF_FONT,
                  textShadow: "0 2px 18px rgba(0, 0, 0, 0.36)",
                }}
                className="max-w-[16ch] text-[clamp(2.05rem,8.8vw,2.75rem)] sm:text-[clamp(2.45rem,6vw,5rem)] font-medium leading-[1.03] sm:leading-[1.01] tracking-[-0.034em] text-[#ffffff] text-balance"
              >
                <span className="block">{beat.lead}</span>
                <span className="block italic font-normal text-[#dce8fa]">
                  {beat.italic}
                </span>
              </h3>

              <p
                style={{
                  textShadow: "0 1px 10px rgba(0, 0, 0, 0.32)",
                }}
                className="mt-5 max-w-[32ch] text-[0.98rem] leading-[1.58] sm:mt-7 sm:max-w-[44ch] sm:text-[clamp(1.02rem,1.48vw,1.24rem)] sm:leading-[1.6] tracking-[-0.008em] text-[#ffffff] text-balance"
              >
                {beat.body.split(" ").map((word, wIdx, arr) => (
                  <span
                    key={wIdx}
                    ref={(el) => {
                      if (!wordRefs.current[idx]) wordRefs.current[idx] = [];
                      wordRefs.current[idx][wIdx] = el;
                    }}
                    style={{ opacity: 0.48 }}
                  >
                    {word}
                    {wIdx < arr.length - 1 ? " " : ""}
                  </span>
                ))}
              </p>
            </div>
          ))}

          {/* Passive whisper-thin scroll progress filament along the bottom edge */}
          <div
            ref={railWrapRef}
            style={{ opacity: 0, visibility: "hidden" }}
            className="absolute inset-x-0 bottom-[max(1.75rem,env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-3 px-6 sm:bottom-12"
          >
            <div className="flex items-center gap-2 text-[11px] tabular-nums tracking-[0.14em] text-white/40">
              <span ref={railCounterRef} className="text-[#7cc0ff]">
                01
              </span>
              <span aria-hidden="true">/</span>
              <span>04</span>
            </div>
            <div className="grid w-44 grid-cols-4 gap-2 sm:w-56">
              {STORY_BEATS.map((beat, idx) => (
                <div
                  key={beat.num}
                  className="relative h-[1.5px] w-full overflow-hidden rounded-full bg-white/[0.14]"
                >
                  <span
                    ref={(el) => {
                      railFillRefs.current[idx] = el;
                    }}
                    style={{ transform: "scaleX(0)" }}
                    className="block h-full w-full origin-left bg-[#0a84ff] shadow-[0_0_10px_#0a84ff]"
                  />
                </div>
              ))}
            </div>
          </div>

        </div>


      </div>
    </section>
  );
}
