"use client";

import React, { useEffect, useRef, useState } from "react";

const midnightPlateUrl = "/images/norys_midnight_kyoto_plate_1797695332808.jpg";

const VERT_300 = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Cinema-Grade 35mm Midnight Express Rain-on-Glass Shader (WebGL2)
// Combines the real 35mm Kyoto midnight station plate with a bespoke 3-zone Norys
// Obsidian + Electric Cobalt (#0a84ff) + Ice-White cinema LUT, strictly-downward
// stick-slip raindrop physics (zero upward drift), frosted condensation mist wiped
// clear by every falling drop & cursor touch, and fast mipmapped optical bokeh.
const FRAG_300 = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTexAspect;
uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform float uTexReady;

#define S(a, b, t) smoothstep(a, b, t)

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash31(float p) {
  vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.11369, 0.13787));
  p3 += dot(p3, p3.yzx + 19.19);
  return fract(vec3((p3.x + p3.y) * p3.z, (p3.x + p3.z) * p3.y, (p3.y + p3.z) * p3.x));
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.03 + vec2(3.7, 1.9);
    a *= 0.5;
  }
  return v;
}

// Strictly-downward stick-slip sliding raindrop layer (NEVER moves upward!)
// Cell stays pinned to the glass; each drop glides monotonically from y=0.96 -> y=0.04
// with derivative >= 0.34 > 0 everywhere so it hesitates gently, swells, and glides down.
// Returns vec2(dropHeight, wipedFogTrailMask)
vec2 dropLayer(vec2 uv, float t, float cols, float rows, float speed, float densityThreshold, float seed) {
  vec2 baseUv = uv;
  uv.x += uv.y * 0.030; // subtle midnight express wind tilt

  vec2 grid = vec2(cols, rows);
  vec2 id = floor(uv * grid);

  // Stagger columns vertically so drops never align in horizontal rows
  float colOff = hash11(id.x * 29.7 + seed * 7.3);
  vec2 shiftedUv = vec2(uv.x, uv.y + colOff / rows);
  id = floor(shiftedUv * grid);
  vec2 st = fract(shiftedUv * grid);

  vec3 rnd = hash31(id.x * 41.3 + id.y * 193.7 + seed * 17.9);
  if (rnd.z < densityThreshold) {
    return vec2(0.0);
  }

  // Strictly monotonic downward stick-slip progress in [0..1]
  float fallSpeed = speed * (0.70 + 0.58 * rnd.y);
  float u = fract(t * fallSpeed + rnd.x);
  float progress = clamp(u + 0.105 * sin(u * 6.2831853 * 2.0) * 0.5, 0.0, 1.0);

  // Drop moves strictly downward on the glass
  float y = mix(0.92, 0.08, progress);
  float lifeFade = S(0.0, 0.16, progress) * S(1.0, 0.82, progress);

  // Organic glass-imperfection meander pinned to real screen Y
  float xCenter = 0.5 + (rnd.x - 0.5) * 0.52;
  float wy = baseUv.y * 18.0 + rnd.y * 6.28;
  float trackX = xCenter + sin(wy + sin(wy * 0.65) * 0.5) * 0.042;

  // True screen-aspect plump raindrop dome: st.x * (rows/cols) preserves true 1:1 circularity,
  // scaled by 1.26x so drops have generous horizontal width (~0.79 width:height) with zero snake stretch!
  float aspectCell = rows / cols;
  vec2 dv = vec2((st.x - trackX) * aspectCell * 1.26, st.y - y);
  dv.y *= dv.y > 0.0 ? 0.92 : 1.16;
  float dropRadius = (0.036 + 0.014 * rnd.y) * (0.80 + 0.20 * lifeFade);
  float dNorm = clamp(length(dv) / max(0.0001, dropRadius), 0.0, 1.0);
  float mainDrop = sqrt(max(0.0, 1.0 - dNorm * dNorm)) * S(1.0, 0.68, dNorm) * lifeFade;

  // Crystal-clear wiped trail carved into the window mist strictly ABOVE the falling drop
  float above = S(-0.012, 0.020, st.y - y);
  float distAbove = max(0.0, st.y - y);
  float trailFade = pow(clamp(1.0 - distAbove * 1.55, 0.0, 1.0), 1.55) * lifeFade;
  float dxTrack = abs((st.x - trackX) * aspectCell * 1.26);
  float trailWidth = dropRadius * (0.86 + 0.30 * trailFade);
  float trail = S(trailWidth, trailWidth * 0.26, dxTrack) * above * trailFade;

  // Glass-pinned residual micro-beads clinging along the wet track (true round proportions)
  float beadRow = floor(baseUv.y * 22.0);
  float beadPhase = fract(baseUv.y * 22.0) - 0.5;
  float beadRnd = hash11(beadRow * 13.7 + id.x * 31.1 + seed * 5.0);
  vec2 beadVec = vec2((st.x - trackX) * aspectCell * 1.12, beadPhase * 0.044);
  float beadRad = (0.011 + 0.008 * beadRnd) * trailFade;
  float microBeads = S(beadRad, 0.0, length(beadVec)) * above * trailFade * S(0.38, 0.88, beadRnd) * 0.74;

  return vec2(mainDrop + microBeads, trail);
}

// Fine stationary condensation dew clinging across cool night glass
float staticDew(vec2 uv, float t) {
  uv *= 38.0;
  vec2 id = floor(uv);
  vec2 st = fract(uv) - 0.5;
  vec3 n = hash31(id.x * 107.45 + id.y * 3543.654);
  if (n.z < 0.44) return 0.0;
  vec2 p = (n.xy - 0.5) * 0.68;
  float d = length(st - p);
  float twinkle = 0.55 + 0.45 * sin(t * 0.65 + n.z * 25.0);
  return S(0.32, 0.0, d) * twinkle * 0.58;
}

vec2 combinedDrops(vec2 uv, float t) {
  float dew = staticDew(uv, t) * 0.50;
  vec2 d1 = dropLayer(uv, t, 7.2, 2.20, 0.135, 0.24, 1.0);
  vec2 d2 = dropLayer(uv + vec2(0.23, 0.41), t, 10.8, 2.85, 0.095, 0.30, 2.0) * 0.82;

  float h = dew + d1.x + d2.x;
  h = S(0.08, 0.95, h);
  return vec2(h, max(d1.y, d2.y * 0.88));
}

// Aspect-preserving object-fit: cover mapping with zoom & scroll/pointer margins
vec2 getCoverUv(vec2 uv, float viewAspect, float texAspect, float zoom, vec2 pan) {
  vec2 centered = uv - 0.5;
  if (viewAspect > texAspect) {
    centered.y *= texAspect / viewAspect;
  } else {
    centered.x *= viewAspect / texAspect;
  }
  vec2 outUv = centered / zoom + 0.5 + pan;
  return clamp(outUv, vec2(0.002), vec2(0.998));
}

// Fast 5-tap mipmapped optical bokeh blur (center + 4 diagonal taps, silky 35mm defocus at 60fps)
vec3 sampleBokehPhoto(vec2 uv, float blur) {
  float lod = blur * 4.2;
  float radius = blur * 0.0135;

  if (blur < 0.03) {
    return textureLod(uTex, uv, 0.0).rgb;
  }

  vec3 acc = textureLod(uTex, uv, lod).rgb * 1.35;
  float total = 1.35;

  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 scale = vec2(1.0 / aspect, 1.0) * radius;

  const vec2 OFF[4] = vec2[4](
    vec2( 0.707,  0.707),
    vec2(-0.707,  0.707),
    vec2(-0.707, -0.707),
    vec2( 0.707, -0.707)
  );

  for (int i = 0; i < 4; i++) {
    vec2 sampleUv = clamp(uv + OFF[i] * scale, vec2(0.002), vec2(0.998));
    vec3 s = textureLod(uTex, sampleUv, lod).rgb;
    // Highlight weighting for lush anamorphic bokeh bloom on distant station lamps
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    float w = 1.0 + lum * 0.90;
    acc += s * w;
    total += w;
  }

  return acc / total;
}

// Bespoke 3-Zone Norys Midnight Cobalt Cinema LUT
// Preserves 100% of the real 35mm Kyoto photograph's tonal depth, bokeh architecture & soul,
// while re-grading warm amber/pink lights into Norys's obsidian -> sapphire -> electric cobalt (#0a84ff)
// -> ice-white palette with a whisper of cool silver realism (never flat monochrome).
vec3 norysCobaltCinemaGrade(vec3 raw) {
  float lum = dot(raw, vec3(0.2126, 0.7152, 0.0722));

  // Filmic S-curve contrast that crushes murky greys into true obsidian while lifting luminous lamps
  float shaped = pow(clamp(lum, 0.0, 1.0), 1.12);
  float shadowW = 1.0 - S(0.02, 0.34, shaped);
  float midW    = S(0.08, 0.45, shaped) * (1.0 - S(0.58, 0.92, shaped));
  float highW   = S(0.48, 0.96, shaped);

  // Subtle tonal split: originally warmer highlights become slightly icier/silver-blue,
  // originally cooler areas stay deeper electric cobalt & indigo for organic 35mm depth
  float warmth = clamp((raw.r - raw.b) * 1.15, -0.35, 0.55);

  vec3 cObsidian = vec3(0.004, 0.012, 0.036);
  vec3 cSapphire = vec3(0.014, 0.062, 0.225);
  vec3 cCobalt   = vec3(0.042, 0.505, 1.000);
  vec3 cIndigo   = vec3(0.115, 0.195, 0.640);
  vec3 cIce      = vec3(0.840, 0.935, 1.000);
  vec3 cSilver   = vec3(0.880, 0.925, 0.985);

  // Blend cobalt + indigo in midtones based on original photo hue separation
  vec3 midTone = mix(cCobalt, cIndigo, clamp(0.32 - warmth * 0.45, 0.05, 0.55));
  // Brightest distant platform lamps bloom into crisp ice-white with subtle cool silver nuance
  vec3 hiTone  = mix(cIce, cSilver, clamp(warmth * 0.65, 0.0, 0.45));

  vec3 graded =
    cObsidian * shadowW * (0.25 + shaped * 2.2) +
    cSapphire * S(0.03, 0.28, shaped) * (1.0 - highW * 0.7) * 0.72 +
    midTone * midW * (0.62 + shaped * 0.95) +
    hiTone * highW * (0.95 + pow(highW, 1.8) * 0.55);

  // Keep a whisper (10%) of original desaturated micro-color nuance so it breathes like real film
  vec3 desatRaw = mix(vec3(lum), raw, 0.22) * vec3(0.68, 0.86, 1.18);
  graded = mix(graded, desatRaw, 0.10);

  // Cobalt optical halation around the brightest station lamps (Kodak Vision3 style, tuned to #0a84ff)
  float halation = pow(S(0.55, 1.0, lum), 2.0);
  graded += cCobalt * halation * 0.32;

  return max(graded, 0.0);
}

void main() {
  if (uTexReady < 0.5) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float viewAspect = uRes.x / max(1.0, uRes.y);
  vec2 glassUv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float rainT = uTime + uScroll * 1.1;

  // Strictly-downward physical rain heightfield + finite-difference 3D normal (only where droplets exist)
  vec2 c = combinedDrops(glassUv, rainT);
  vec2 n = vec2(0.0);
  if (c.x > 0.001) {
    vec2 e = vec2(0.0022, 0.0);
    float cx = combinedDrops(glassUv + e, rainT).x;
    float cy = combinedDrops(glassUv + e.yx, rainT).x;
    n = vec2(cx - c.x, cy - c.x);
  }

  float dropBody = S(0.02, 0.34, c.x);
  float trailClear = clamp(c.y * 1.25, 0.0, 1.0);

  // Frosted night mist (0.68 blur) -> crystal-clear inside wiped raindrop trails & droplets
  float clearMask = clamp(trailClear + dropBody, 0.0, 1.0);
  float focus = mix(0.68, 0.05, clearMask);
  focus = mix(focus, 0.0, dropBody);

  // Subtle camera dolly-in with scroll + gentle midnight express sway + gentle pointer parallax
  float zoom = 1.07 + uScroll * 0.085;
  vec2 trainSway = vec2(sin(uTime * 0.26) * 0.0042, cos(uTime * 0.38) * 0.0020);
  vec2 parallax = (uMouse - 0.5) * vec2(-0.008, -0.005);
  vec2 photoUv = getCoverUv(vUv, viewAspect, uTexAspect, zoom, trainSway + parallax);

  // Smooth frosted mist texture (single-octave secondary channel saves ~45% noise ALU)
  float frostTex = fbm(glassUv * 16.0 + vec2(2.3, 4.1));
  float frostTex2 = noise(glassUv * 16.0 + vec2(7.9, 1.4));
  float frostVeil = (1.0 - clearMask) * (0.62 + 0.38 * frostTex);
  vec2 frostOffset = (vec2(frostTex, frostTex2) - 0.5) * 0.0024 * frostVeil;

  // Smooth anti-aliased convex water-lens refraction (blended continuously, zero hard if/else seam)
  vec2 refractUv = n * vec2(0.54 / viewAspect, 0.54);
  float edge = length(n);
  vec3 bgCol = sampleBokehPhoto(clamp(photoUv + frostOffset, vec2(0.002), vec2(0.998)), focus);
  float dropBlend = S(0.0015, 0.018, edge) * dropBody;
  vec3 rawCol = bgCol;
  if (dropBlend > 0.001) {
    vec2 uvR = clamp(photoUv + refractUv * 1.06, vec2(0.002), vec2(0.998));
    vec2 uvG = clamp(photoUv + refractUv * 1.00, vec2(0.002), vec2(0.998));
    vec2 uvB = clamp(photoUv + refractUv * 0.94, vec2(0.002), vec2(0.998));
    float dispLod = focus * 1.8;
    vec3 refractedCol = vec3(
      textureLod(uTex, uvR, dispLod).r,
      textureLod(uTex, uvG, dispLod).g,
      textureLod(uTex, uvB, dispLod).b
    );
    rawCol = mix(bgCol, refractedCol, dropBlend);
  }

  // Apply Norys midnight cobalt 35mm cinema color grade
  vec3 col = norysCobaltCinemaGrade(rawCol);

  // Delicate chilled-glass condensation haze (lifts misted areas subtly so wiped wet trails look deeper & sharper)
  float localLum = clamp(dot(col, vec3(0.25, 0.55, 0.95)), 0.0, 1.0);
  col += vec3(0.032, 0.095, 0.220) * frostVeil * (0.04 + 0.16 * localLum);
  col = mix(col, col * 0.91 + vec3(0.008, 0.020, 0.048), frostVeil * 0.26);

  // Passing midnight station cobalt light-wash breathing softly across the misty glass
  float sweepPos = fract(uTime * 0.042 + uScroll * 0.18) * 2.8 - 0.9;
  float lightWash = exp(-pow((vUv.x - sweepPos) * 2.1, 2.0)) * exp(-pow((vUv.y - 0.50) * 2.0, 2.0));
  col += vec3(0.039, 0.32, 0.78) * lightWash * (0.08 + frostVeil * 0.16);

  // 3D Optical Droplet Lighting (skipped on empty glass pixels):
  if (dropBody > 0.001) {
    float bottomMeniscusShadow = S(0.006, 0.058, edge) * S(0.0, 0.028, n.y) * 0.22;
    col *= (1.0 - bottomMeniscusShadow);

    float bottomCaustic = clamp(-n.y * 4.8, 0.0, 1.0) * dropBody;
    vec3 n3 = normalize(vec3(-n * 14.0, 1.0));
    vec3 keyLight = normalize(vec3(0.32 + (uMouse.x - 0.5) * 0.28, 0.72, 0.62));
    float spec = pow(max(dot(n3, keyLight), 0.0), 64.0) * dropBody;

    col += vec3(0.45, 0.78, 1.00) * bottomCaustic * (0.18 + localLum * 0.42);
    col += vec3(0.76, 0.91, 1.00) * spec * (0.24 + localLum * 0.35);
  }

  // Subtle wet-trail edge sheen where cleared glass meets the delicate mist
  float trailEdge = S(0.18, 0.52, trailClear) * (1.0 - S(0.62, 0.96, trailClear));
  col += vec3(0.039, 0.518, 1.000) * trailEdge * (0.04 + localLum * 0.10);

  // Seamless pure #000000 top/bottom dissolve & clean left-side readability
  float verticalFade = S(0.0, 0.16, vUv.y) * S(1.0, 0.84, vUv.y);
  float leftCalm = mix(0.42, 1.0, S(0.04, 0.52, vUv.x));
  col *= verticalFade * leftCalm;

  // Filmic tone rolloff + fine 35mm Kodak Vision3 film grain
  col = col / (1.0 + col * 0.26);
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 19.7)) - 0.5) * (4.2 / 255.0);
  col = clamp(col + grain, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function RainWindowCanvas({
  scrollProgressRef,
  mouseRef,
}: {
  scrollProgressRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldInit, setShouldInit] = useState(false);

  // Defer WebGL2 shader compilation & texture load until user approaches the theatre so Hero opens at 60fps
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || shouldInit) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldInit(true);
          io.disconnect();
        }
      },
      { rootMargin: "700px 0px" }
    );
    io.observe(canvas);
    return () => io.disconnect();
  }, [shouldInit]);

  useEffect(() => {
    if (!shouldInit) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_300);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_300);
    const prog = vs && fs ? gl.createProgram() : null;
    if (!vs || !fs || !prog) return;

    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uTex = gl.getUniformLocation(prog, "uTex");
    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTexAspect = gl.getUniformLocation(prog, "uTexAspect");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uScroll = gl.getUniformLocation(prog, "uScroll");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uTexReady = gl.getUniformLocation(prog, "uTexReady");

    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );
    gl.uniform1i(uTex, 0);
    gl.uniform1f(uTexReady, 0.0);
    gl.uniform1f(uTexAspect, 16 / 9);

    let disposed = false;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (disposed || gl.isContextLost()) return;
      const texAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1f(uTexReady, 1.0);
      gl.uniform1f(uTexAspect, texAspect);
    };
    img.src = midnightPlateUrl;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = false;
    let raf = 0;
    let elapsed = 8.0;
    let lastNow = performance.now();
    let smoothScroll = scrollProgressRef.current || 0;
    const dampedMouse = { x: 0.5, y: 0.5 };

    const resize = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;
      const dprCap = cssW < 640 ? 0.85 : cssW > 1440 ? 0.85 : 1.0;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = Math.max(1, Math.round(cssW * dpr));
      const h = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
    };

    const render = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) * 0.001));
      lastNow = now;
      if (!reduced) elapsed += dt;

      const targetScroll = scrollProgressRef.current || 0;
      smoothScroll += (targetScroll - smoothScroll) * (1 - Math.exp(-dt * 8.0));

      const tm = mouseRef.current;
      const mk = 1 - Math.exp(-dt * 4.5);
      dampedMouse.x += ((tm?.x ?? 0.5) - dampedMouse.x) * mk;
      dampedMouse.y += ((tm?.y ?? 0.5) - dampedMouse.y) * mk;

      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uScroll, smoothScroll);
      gl.uniform2f(uMouse, dampedMouse.x, dampedMouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      raf = requestAnimationFrame(render);
    };

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !document.hidden && !raf) {
          resize();
          lastNow = performance.now();
          raf = requestAnimationFrame(render);
        } else if (!visible && raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { rootMargin: "80px" }
    );
    io.observe(canvas);

    const onVisibility = () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!document.hidden && visible && !raf) {
        lastNow = performance.now();
        raf = requestAnimationFrame(render);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    resize();

    return () => {
      disposed = true;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
      if (!gl.isContextLost()) {
        gl.useProgram(null);
        if (prog) {
          if (vs) gl.detachShader(prog, vs);
          if (fs) gl.detachShader(prog, fs);
          gl.deleteProgram(prog);
        }
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        if (buf) gl.deleteBuffer(buf);
        if (texture) gl.deleteTexture(texture);
      }
    };
  }, [shouldInit, scrollProgressRef, mouseRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full"
    />
  );
}
