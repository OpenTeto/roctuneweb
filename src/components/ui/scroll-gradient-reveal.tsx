"use client";

import * as React from "react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

/**
 * Scroll Gradient Reveal by Cycloto (https://cycloto.com), enhanced with:
 * - transparentBefore: transparent above the rising wave so a pinned Hero stays visible
 * - ribbonMode: renders the glowing blue arch + a velvety black fade hugging the entire
 *   underside of the curve, then fades to transparent inside the dome so content beneath
 *   emerges directly out of the curved blue ribbon.
 */

type TextPosition =
  | "top-left"
  | "top-center"
  | "center"
  | "bottom-left"
  | "bottom-center";

export interface WaveShaderOptions {
  beforeColor?: string;
  transparentBefore?: boolean;
  /** When true, fades back to transparent below the hugging black inner shadow so the clipped after-scene shows through cleanly. */
  ribbonMode?: boolean;
  gradient?: string[];
  afterColor?: string;
  waveHeight?: number;
  waveWidth?: number;
  wavePosition?: number;
  softness?: number;
  grain?: number;
}

export interface RisingWaveHandle {
  draw: (
    reveal: number,
    wavePositionOverride?: number,
    timeSec?: number,
    mouseX?: number,
    mouseY?: number
  ) => void;
}

export interface ScrollGradientRevealProps extends WaveShaderOptions {
  /** How many screens of scrolling the reveal lasts (1.5 or more). */
  scrollLength?: number;
  /** How gently it follows your scrolling (0 = instantly, 0.95 = very floaty). */
  smoothness?: number;

  /** Two lines shown before the reveal (leave both empty to hide). */
  beforeText?: string;
  beforeText2?: string;
  beforeTextColor?: string;
  beforeTextColor2?: string;
  beforePosition?: TextPosition;
  /** Two lines shown once the reveal is complete (leave both empty to hide). */
  afterText?: string;
  afterText2?: string;
  afterTextColor?: string;
  afterTextColor2?: string;
  afterPosition?: TextPosition;

  /** Text size in px: 1200px wide or more, 810–1199px, and below 810px. */
  fontSize?: number;
  tabletFontSize?: number;
  phoneFontSize?: number;
  fontWeight?: number;
  /** Defaults to your site's font. */
  fontFamily?: string;
  letterSpacing?: string;
  lineHeight?: string | number;

  /** Optional pinned underlay content rendered inside the sticky viewport underneath the rising wave. */
  children?: React.ReactNode;
  id?: string;
  /** Accessible name of the section. */
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}

const MAX_COLORS = 8; // before + up to 6 gradient colours + after

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
function smooth(a: number, b: number, v: number) {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const revealOf = (raw: number) => clamp01(raw / 0.88);

/**
 * Generates a CSS `clip-path: polygon(...)` matching the EXACT 2D Gaussian bell curve
 * of the WebGL wave shader at the solid opaque crest seam (`rawT = 0.48`).
 * Using percentage-based CSS `polygon()` guarantees measurement against the element's
 * exact border-box (1:1 with `gl_FragCoord.xy / uRes`), never skewed by overflowing children.
 */
export function buildWaveDomePolygon(
  reveal: number,
  aspect: number,
  {
    waveHeight = 0.6,
    waveWidth = 0.25,
    wavePosition = 0.5,
    softness = 0.5,
  }: {
    waveHeight?: number;
    waveWidth?: number;
    wavePosition?: number;
    softness?: number;
  } = {}
): string {
  const p = clamp01(reveal);
  if (p <= 0.001) return "polygon(0% 101%, 100% 101%, 100% 101%, 0% 101%)";

  const g = clamp01(p / 0.5);
  const grow = 1 - (1 - g) * (1 - g);
  const rise = Math.pow(p * p * (3 - 2 * p), 1.35);
  const safeAspect = aspect > 0.05 ? aspect : 1.6;
  const w = waveWidth * clamp(1.6 / safeAspect, 1.0, 1.9);
  const denom = Math.max(w, 0.01);
  const band = Math.max(0.02, softness);
  const baseRise = rise * (1.0 + band + 0.02);

  const steps = 28;
  const pts: string[] = ["0% 101%"];
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const a = (x - wavePosition) / denom;
    const bell = Math.exp(-a * a);
    const edge = baseRise + waveHeight * grow * bell;
    // Place the clip boundary right inside the 100%-opaque crest (rawT = 0.48),
    // which is completely blanketed by the WebGL ribbon (alpha === 1.0 across 0.40..0.70).
    const seamUvY = edge - 0.48 * band;
    const yPct = clamp((1.0 - seamUvY) * 100, -1, 101);
    pts.push(`${(x * 100).toFixed(2)}% ${yPct.toFixed(2)}%`);
  }
  pts.push("100% 101%");
  return `polygon(${pts.join(", ")})`;
}

// Turn any CSS colour into [r, g, b] numbers between 0 and 1.
let colorCtx: CanvasRenderingContext2D | null = null;
function toRGB(input: string): [number, number, number] {
  let str = String(input || "#000").trim();
  if (!colorCtx) colorCtx = document.createElement("canvas").getContext("2d");
  if (colorCtx) {
    colorCtx.fillStyle = "#000";
    colorCtx.fillStyle = str;
    str = String(colorCtx.fillStyle);
  }
  if (str[0] === "#") {
    const n = parseInt(str.slice(1, 7), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const nums = str.match(/[\d.]+/g);
  if (nums && nums.length >= 3)
    return [+nums[0] / 255, +nums[1] / 255, +nums[2] / 255];
  return [0, 0, 0];
}

// ---------- WebGL ----------

const VERT =
  "attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }";
const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uP;
uniform vec3 uCol[${MAX_COLORS}];
uniform float uCount;
uniform float uAmp;
uniform float uWidth;
uniform float uCenter;
uniform float uBand;
uniform float uGrain;
uniform float uTransparentBefore;
uniform float uRibbonMode;
uniform float uTime;
uniform vec2 uMouse;

float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec2 silkWarp(vec2 p, float t) {
  float a = sin(p.x * 1.45 + t * 0.34) * 0.38 + cos(p.y * 1.85 - t * 0.28) * 0.32;
  float b = cos(p.y * 1.35 + t * 0.26) * 0.36 + sin(p.x * 1.65 + t * 0.31) * 0.28;
  return p + vec2(a, b) * 0.52;
}

vec3 ramp(float t){
  float seg = t * (uCount - 1.0);
  vec3 c = uCol[0];
  for (int i = 1; i < ${MAX_COLORS}; i++) {
    if (float(i) < uCount) {
      float k = clamp(seg - float(i - 1), 0.0, 1.0);
      c = mix(c, uCol[i], k);
    }
  }
  return c;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float p = clamp(uP, 0.0, 1.0);
  float g = clamp(p / 0.5, 0.0, 1.0);
  float grow = 1.0 - (1.0 - g) * (1.0 - g);
  float rise = p * p * (3.0 - 2.0 * p);
  rise = pow(rise, 1.35);
  float aspect = uRes.x / max(1.0, uRes.y);
  float w = uWidth * clamp(1.6 / aspect, 1.0, 1.9);
  float a = (uv.x - uCenter) / max(w, 0.01);
  float bell = exp(-a * a);
  float edge = rise * (1.0 + uBand + 0.02) + uAmp * grow * bell;

  if (uRibbonMode > 0.5) {
    // Exact eclipse crest seam matching buildWaveDomePolygon (seamUvY = edge - 0.48 * uBand)
    float crestY = edge - 0.48 * uBand;
    float dist = uv.y - crestY;
    float t = uTime * 0.16;

    // Calm, weighty liquid silk veil anchored to screen space so scrolling never whips the waves
    vec2 sp = (uv - vec2(0.5, 0.28 + crestY * 0.14)) * vec2(aspect, 1.0);
    vec2 mp = (uMouse - vec2(0.5, 0.5)) * vec2(aspect, 1.0);
    float mDist = length(sp - mp);
    vec2 pPull = (sp - mp) * exp(-mDist * 2.2) * 0.08;

    vec2 w1 = silkWarp((sp - pPull) * 0.95, t);
    vec2 w2 = silkWarp(w1 * 1.05 + vec2(0.24, -0.18), -t * 0.62);

    float foldA = 0.5 + 0.5 * sin(w2.x * 1.85 + w2.y * 1.55 + t * 0.22);
    float foldB = 0.5 + 0.5 * cos(w2.y * 2.35 - w1.x * 1.35 - t * 0.18);
    float silk = pow(clamp(foldA * 0.6 + foldB * 0.4, 0.0, 1.0), 1.9);

    // Delicate luminous ice-blue silk filaments drifting slowly above the crest
    float filament = pow(1.0 - abs(sin(w2.x * 1.75 + w2.y * 1.35 + t * 0.18)), 8.0);

    // Volumetric atmospheric silk bloom radiating above the curved crest
    float aboveMask = smoothstep(-0.03, 0.045, dist);
    float upFade = exp(-max(0.0, dist) * 2.65);
    float upperSilk = aboveMask * exp(-max(0.0, dist) * 1.85) * (0.4 + silk * 0.88);

    // Sculptural cobalt-ice eclipse rim & soft sapphire halo hugging dist == 0
    float rimSharp = exp(-abs(dist) * 32.0) * (0.58 + 0.42 * bell);
    float rimHalo  = exp(-abs(dist) * 9.5) * (0.45 + 0.55 * bell);
    float focusX   = exp(-pow((uv.x - uMouse.x) * 2.4, 2.0));
    float rimGleam = rimSharp * (0.76 + 0.62 * focusX);

    // Side framing vignette (softens cleanly as the wave sweeps full-screen)
    float travel = smoothstep(0.18, 0.55, p);
    float sideVig = mix(0.48 + 0.52 * exp(-pow((uv.x - 0.5) * 1.28, 2.0)), 1.0, travel * 0.72);

    // Strict Norys palette
    vec3 cDeep   = vec3(0.032, 0.088, 0.235);
    vec3 cCobalt = vec3(0.039, 0.518, 1.000);
    vec3 cIce    = vec3(0.620, 0.840, 1.000);

    vec3 colGlow = vec3(0.0);
    colGlow += cDeep * upperSilk * sideVig * 0.96;
    colGlow += cCobalt * rimHalo * (0.56 + silk * 0.42) * sideVig;
    colGlow += cCobalt * upFade * aboveMask * silk * 0.34 * sideVig;
    colGlow += cIce * filament * upFade * aboveMask * sideVig * 0.24;
    colGlow += mix(cCobalt, cIce, 0.62) * rimGleam * 0.78;

    // Quiet top zone only while resting on the hero so display serif stays razor sharp
    float topCalm = mix(smoothstep(0.94, 0.34, uv.y), 1.0, travel);
    colGlow *= mix(0.32, 1.0, topCalm);

    // Melt smoothly from bright eclipse rim (dist = 0) to pure pitch black beneath the arch
    float underColorFade = 1.0 - smoothstep(0.0, 0.085, -dist);
    vec3 col = colGlow * underColorFade;

    // Solid opaque seal covering the clip seam (dist = 0 -> -0.09), then velvety feather to transparent
    float seamCover = smoothstep(0.022, 0.002, dist) * (1.0 - smoothstep(0.09, 0.24, -dist));
    float glowAlpha = clamp(max(col.r, max(col.g, col.b)) * 1.08, 0.0, 1.0);
    float alpha = clamp(max(seamCover, glowAlpha), 0.0, 1.0);
    alpha *= smoothstep(0.0, 0.002, p);

    // Fine 35mm cinema grain (keeps valid premultiplied bounds: rgb <= alpha)
    float n = (hash(gl_FragCoord.xy + fract(uP * 97.0 + uTime * 11.7)) - 0.5) * (uGrain / 255.0);
    vec3 outRgb = clamp(col + n * alpha, 0.0, alpha);
    gl_FragColor = vec4(outRgb, alpha);
    return;
  }

  float rawT = clamp((edge - uv.y) / max(uBand, 0.001), 0.0, 1.0);
  float t = rawT * rawT * (3.0 - 2.0 * rawT);
  vec3 col = ramp(t);

  float alpha = 1.0;
  if (uTransparentBefore > 0.5) {
    alpha = smoothstep(0.0, 0.52, t);
    alpha *= smoothstep(0.0, 0.002, p);
  }

  float n = (hash(gl_FragCoord.xy + fract(uP * 97.0 + uTime * 7.3)) - 0.5) * (uGrain / 255.0);
  col = clamp(col + n * alpha, 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

interface GLState {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  vs: WebGLShader;
  fs: WebGLShader;
  buf: WebGLBuffer;
  u: Record<string, WebGLUniformLocation | null>;
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function freeGL(
  gl: WebGLRenderingContext,
  p: {
    prog?: WebGLProgram | null;
    vs?: WebGLShader | null;
    fs?: WebGLShader | null;
    buf?: WebGLBuffer | null;
  }
) {
  if (gl.isContextLost()) return;
  gl.useProgram(null);
  if (p.prog) {
    if (p.vs) gl.detachShader(p.prog, p.vs);
    if (p.fs) gl.detachShader(p.prog, p.fs);
    gl.deleteProgram(p.prog);
  }
  if (p.vs) gl.deleteShader(p.vs);
  if (p.fs) gl.deleteShader(p.fs);
  if (p.buf) gl.deleteBuffer(p.buf);
}

function initGL(canvas: HTMLCanvasElement, alpha: boolean): GLState | null {
  const gl = canvas.getContext("webgl", {
    antialias: false,
    alpha,
    premultipliedAlpha: true,
  });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  const prog = vs && fs ? gl.createProgram() : null;
  if (!vs || !fs || !prog) {
    freeGL(gl, { vs, fs, prog });
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    freeGL(gl, { vs, fs, prog });
    return null;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  if (!buf) {
    freeGL(gl, { vs, fs, prog });
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u: Record<string, WebGLUniformLocation | null> = {};
  [
    "uRes",
    "uP",
    "uCol",
    "uCount",
    "uAmp",
    "uWidth",
    "uCenter",
    "uBand",
    "uGrain",
    "uTransparentBefore",
    "uRibbonMode",
    "uTime",
    "uMouse",
  ].forEach((n) => (u[n] = gl.getUniformLocation(prog, n)));
  return { gl, prog, vs, fs, buf, u };
}

/**
 * Imperatively driven rising-hill WebGL canvas so a parent scroll timeline
 * can render the glowing blue arch + hugging black inner fade in the exact same
 * animation frame as the curved dome clip-path.
 */
export const RisingWaveCanvas = forwardRef<
  RisingWaveHandle,
  WaveShaderOptions & { className?: string }
>(function RisingWaveCanvas(
  {
    beforeColor = "#0c0c0e",
    transparentBefore = true,
    ribbonMode = false,
    gradient = ["#10192d", "#1c3d7a", "#0a84ff", "#0c1d3d"],
    afterColor = "#000000",
    waveHeight = 0.6,
    waveWidth = 0.25,
    wavePosition = 0.5,
    softness = 0.46,
    grain = 4,
    className = "",
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<GLState | null>(null);
  const [noGL, setNoGL] = useState(false);

  const needsAlpha = transparentBefore || ribbonMode;
  const colorList = needsAlpha
    ? [...gradient.filter(Boolean).slice(0, MAX_COLORS - 1), afterColor]
    : [beforeColor, ...gradient.filter(Boolean).slice(0, MAX_COLORS - 2), afterColor];
  const colorKey = colorList.join("|");

  const optsRef = useRef({
    colorKey,
    colorList,
    transparentBefore,
    ribbonMode,
    needsAlpha,
    waveHeight,
    waveWidth,
    wavePosition,
    softness,
    grain,
  });
  optsRef.current = {
    colorKey,
    colorList,
    transparentBefore,
    ribbonMode,
    needsAlpha,
    waveHeight,
    waveWidth,
    wavePosition,
    softness,
    grain,
  };

  const cacheRef = useRef({
    colorsFor: "",
    colors: new Float32Array(MAX_COLORS * 3),
    lastP: 0,
    w: 0,
    h: 0,
    staticKey: "",
    hidden: false,
  });

  const syncSize = () => {
    const canvas = canvasRef.current;
    const gl = glRef.current;
    if (!canvas || !gl) return;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW <= 0 || cssH <= 0) return;
    // Soft glowing silk wave upscales cleanly from 0.85x DPR (~3x fewer fragment pixels on HiDPI)
    const dpr = Math.min(window.devicePixelRatio || 1, 0.85);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      cacheRef.current.w = w;
      cacheRef.current.h = h;
      gl.gl.viewport(0, 0, w, h);
      gl.gl.uniform2f(gl.u.uRes, w, h);
    }
  };

  const renderReveal = (
    reveal: number,
    wavePositionOverride?: number,
    timeSec = 0,
    mouseX = 0.5,
    mouseY = 0.5
  ) => {
    const p = clamp01(reveal);
    cacheRef.current.lastP = p;
    const gl = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas) {
      if (fadeRef.current) {
        fadeRef.current.style.opacity = optsRef.current.ribbonMode ? "0" : String(p);
      }
      return;
    }
    const s = optsRef.current;
    // In ribbonMode, once the wave crest is fully off the top of the viewport, hide and skip GPU work
    if (s.ribbonMode && p >= 0.998) {
      if (!cacheRef.current.hidden) {
        canvas.style.visibility = "hidden";
        cacheRef.current.hidden = true;
      }
      return;
    }
    if (cacheRef.current.hidden) {
      canvas.style.visibility = "visible";
      cacheRef.current.hidden = false;
    }
    if (cacheRef.current.w === 0 || cacheRef.current.h === 0) {
      syncSize();
    }
    const { gl: c, u } = gl;
    if (cacheRef.current.colorsFor !== s.colorKey) {
      const arr = new Float32Array(MAX_COLORS * 3);
      s.colorList.forEach((col, i) => arr.set(toRGB(col), i * 3));
      cacheRef.current.colors = arr;
      cacheRef.current.colorsFor = s.colorKey;
      c.uniform3fv(u.uCol, arr);
      c.uniform1f(u.uCount, s.colorList.length);
    }
    const staticKey = `${s.waveHeight}|${s.waveWidth}|${s.softness}|${s.grain}|${s.transparentBefore}|${s.ribbonMode}`;
    if (cacheRef.current.staticKey !== staticKey) {
      cacheRef.current.staticKey = staticKey;
      c.uniform1f(u.uAmp, s.waveHeight);
      c.uniform1f(u.uWidth, s.waveWidth);
      c.uniform1f(u.uBand, Math.max(0.02, s.softness));
      c.uniform1f(u.uGrain, s.grain);
      c.uniform1f(u.uTransparentBefore, s.transparentBefore ? 1.0 : 0.0);
      c.uniform1f(u.uRibbonMode, s.ribbonMode ? 1.0 : 0.0);
    }
    c.uniform1f(u.uP, p);
    c.uniform1f(
      u.uCenter,
      wavePositionOverride !== undefined ? wavePositionOverride : s.wavePosition
    );
    c.uniform1f(u.uTime, timeSec);
    c.uniform2f(u.uMouse, mouseX, 1.0 - mouseY);
    c.drawArrays(c.TRIANGLES, 0, 3);
  };

  useImperativeHandle(ref, () => ({ draw: renderReveal }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = initGL(canvas, needsAlpha);
    glRef.current = gl;
    cacheRef.current.colorsFor = "";
    cacheRef.current.staticKey = "";
    cacheRef.current.w = 0;
    cacheRef.current.h = 0;
    if (!gl) setNoGL(true);
    else syncSize();
    renderReveal(cacheRef.current.lastP);

    const ro = new ResizeObserver(() => {
      syncSize();
    });
    ro.observe(canvas);

    const onLost = (e: Event) => {
      e.preventDefault();
      glRef.current = null;
      setNoGL(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);
    return () => {
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      if (glRef.current) freeGL(glRef.current.gl, glRef.current);
      glRef.current = null;
    };
  }, [needsAlpha]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block h-full w-full ${className}`}
        style={{ display: noGL ? "none" : "block" }}
      />
      <div
        ref={fadeRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${className}`}
        style={{
          background: afterColor,
          opacity: 0,
          display: noGL ? "block" : "none",
        }}
      />
    </>
  );
});

// Where a text block sits, and the base transform that centres it.
function placement(pos: TextPosition) {
  const isCenter = pos === "center";
  const isTop = pos.startsWith("top");
  const midX = isCenter || pos.endsWith("center");
  const pad = "clamp(20px, 3.5vw, 48px)";
  const style: React.CSSProperties = {
    left: midX ? "50%" : pad,
    right: midX ? "auto" : pad,
    top: isCenter ? "50%" : isTop ? pad : "auto",
    bottom: !isCenter && !isTop ? pad : "auto",
    textAlign: midX ? "center" : "left",
    maxWidth: midX ? "90%" : undefined,
    width: midX ? "max-content" : undefined,
  };
  const base = `translate(${midX ? "-50%" : "0"}, ${isCenter ? "-50%" : "0"})`;
  return { style, base };
}

export function ScrollGradientReveal({
  beforeColor = "#F7F3F0",
  transparentBefore = false,
  gradient = ["#F1E3DC", "#D9A48C", "#B0603F", "#5E2A1B"],
  afterColor = "#120A07",
  scrollLength = 3,
  waveHeight = 0.6,
  waveWidth = 0.25,
  wavePosition = 0.5,
  softness = 0.38,
  grain = 4,
  smoothness = 0.12,
  beforeText = "Scroll to",
  beforeText2 = "reveal the glow",
  beforeTextColor = "#1A0F0B",
  beforeTextColor2 = "rgba(26, 15, 11, 0.45)",
  beforePosition = "center",
  afterText = "Something new",
  afterText2 = "is rising",
  afterTextColor = "#F3F5F9",
  afterTextColor2 = "rgba(243, 245, 249, 0.5)",
  afterPosition = "center",
  fontSize = 56,
  tabletFontSize = 48,
  phoneFontSize = 34,
  fontWeight = 600,
  fontFamily,
  letterSpacing = "-0.06em",
  lineHeight = 1.05,
  children,
  id,
  label = "Scroll gradient reveal",
  className = "",
  style,
}: ScrollGradientRevealProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const underlayRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<RisingWaveHandle>(null);
  const beforeRef = useRef<HTMLDivElement>(null);
  const afterRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  const before = placement(beforePosition);
  const after = placement(afterPosition);

  const settingsRef = useRef({
    smoothness,
    beforeBase: before.base,
    afterBase: after.base,
  });
  settingsRef.current = {
    smoothness,
    beforeBase: before.base,
    afterBase: after.base,
  };

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!track || !stage) return;

    let shown = 0;
    let target = 0;
    let raf = 0;
    let visible = true;
    const mq = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

    const place = (
      el: HTMLDivElement | null,
      base: string,
      opacity: number,
      shift: number,
      blur: number
    ) => {
      if (!el) return;
      el.style.opacity = String(opacity);
      el.style.transform = `${base} translateY(${shift}px)`;
      el.style.filter = blur > 0.05 ? `blur(${blur}px)` : "none";
    };

    const draw = () => {
      const s = settingsRef.current;
      const reveal = revealOf(shown);
      if (underlayRef.current) {
        underlayRef.current.style.pointerEvents = reveal > 0.65 ? "none" : "auto";
      }
      waveRef.current?.draw(reveal);
      const out = smooth(0.12, 0.45, reveal);
      const inn = smooth(0.78, 1.0, reveal);
      place(beforeRef.current, s.beforeBase, 1 - out, -out * 24, out * 6);
      place(afterRef.current, s.afterBase, inn, (1 - inn) * 24, (1 - inn) * 6);
    };

    const read = () => {
      const rect = track.getBoundingClientRect();
      const total = rect.height - stage.offsetHeight;
      target = total > 0 ? clamp01(-rect.top / total) : 0;
    };
    const tick = () => {
      raf = 0;
      const k =
        mq && mq.matches
          ? 1
          : 1 - clamp01(settingsRef.current.smoothness) * 0.9;
      const diff = target - shown;
      shown = Math.abs(diff) < 0.0005 ? target : shown + diff * k;
      draw();
      if (shown !== target) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!visible) return;
      read();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        if (visible) kick();
      });
      io.observe(track);
    }
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        setWidth(stage.getBoundingClientRect().width || 1200);
        draw();
        kick();
      });
      ro.observe(stage);
    }
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    read();
    shown = target;
    tick();

    return () => {
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const size =
    width >= 1200 ? fontSize : width >= 810 ? tabletFontSize : phoneFontSize;
  const textStyle: React.CSSProperties = {
    fontSize: size,
    fontWeight,
    fontFamily,
    letterSpacing,
    lineHeight,
  };
  const showBefore = !!(beforeText || beforeText2);
  const showAfter = !!(afterText || afterText2);

  return (
    <section
      id={id}
      aria-label={label}
      className={"relative block w-full " + className}
      style={style}
    >
      <div
        ref={trackRef}
        className="relative w-full"
        style={{ height: `${Math.max(1.5, scrollLength) * 100}vh` }}
      >
        <div
          ref={stageRef}
          className="sticky top-0 h-screen w-full overflow-hidden [height:100lvh]"
          style={{ background: transparentBefore ? "transparent" : beforeColor }}
        >
          {children && (
            <div ref={underlayRef} className="absolute inset-0 z-0">
              {children}
            </div>
          )}
          <RisingWaveCanvas
            ref={waveRef}
            beforeColor={beforeColor}
            transparentBefore={transparentBefore}
            gradient={gradient}
            afterColor={afterColor}
            waveHeight={waveHeight}
            waveWidth={waveWidth}
            wavePosition={wavePosition}
            softness={softness}
            grain={grain}
            className="z-10"
          />
          {showBefore && (
            <div
              ref={beforeRef}
              className="pointer-events-none absolute z-20 will-change-[opacity,transform]"
              style={{ ...before.style, ...textStyle, transform: before.base }}
            >
              {beforeText && (
                <p className="m-0" style={{ color: beforeTextColor }}>
                  {beforeText}
                </p>
              )}
              {beforeText2 && (
                <p className="m-0" style={{ color: beforeTextColor2 }}>
                  {beforeText2}
                </p>
              )}
            </div>
          )}
          {showAfter && (
            <div
              ref={afterRef}
              className="pointer-events-none absolute z-20 will-change-[opacity,transform]"
              style={{
                ...after.style,
                ...textStyle,
                transform: after.base,
                opacity: 0,
              }}
            >
              {afterText && (
                <p className="m-0" style={{ color: afterTextColor }}>
                  {afterText}
                </p>
              )}
              {afterText2 && (
                <p className="m-0" style={{ color: afterTextColor2 }}>
                  {afterText2}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default ScrollGradientReveal;
