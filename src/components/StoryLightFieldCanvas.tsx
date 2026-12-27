"use client";

import React, { useEffect, useRef } from "react";

const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Shared Hero wave GLSL used by BOTH the ultra-fast Hero boot shader (~8ms compile) and Morph A shader
const HERO_WAVE_GLSL = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 silkWarp(vec2 p, float t) {
  float a = sin(p.x * 1.45 + t * 0.34) * 0.38 + cos(p.y * 1.85 - t * 0.28) * 0.32;
  float b = cos(p.y * 1.35 + t * 0.26) * 0.36 + sin(p.x * 1.65 + t * 0.31) * 0.28;
  return p + vec2(a, b) * 0.52;
}

vec4 heroWaveUnified(vec2 uv, float aspect, float tSec, vec2 mouse, float reveal, float center, float morph) {
  float p = clamp(reveal, 0.0, 1.0);
  float g = clamp(p / 0.5, 0.0, 1.0);
  float grow = 1.0 - (1.0 - g) * (1.0 - g);
  float rise = pow(p * p * (3.0 - 2.0 * p), 1.35);

  float mPull = smoothstep(0.0, 0.55, morph);
  float w = mix(0.36, 0.285, mPull) * clamp(1.6 / aspect, 1.0, 1.9);
  float a = (uv.x - center) / max(w, 0.01);
  float bell = exp(-a * a);

  float band = 0.44;
  float edge = rise * (1.0 + band + 0.02) + 0.54 * grow * bell;
  float crestY = (edge - 0.48 * band) - mPull * 0.04 + mPull * 0.095 * bell;
  float dist = uv.y - crestY;
  float t = tSec * 0.16;

  vec2 sp = (uv - vec2(0.5, 0.28 + crestY * 0.14)) * vec2(aspect, 1.0);
  vec2 mp = (mouse - vec2(0.5, 0.5)) * vec2(aspect, 1.0);
  float mDist = length(sp - mp);
  vec2 pPull = (sp - mp) * exp(-mDist * 2.2) * 0.08;

  vec2 w1 = silkWarp((sp - pPull) * 0.95, t);
  vec2 w2 = silkWarp(w1 * 1.05 + vec2(0.24, -0.18), -t * 0.62);

  float foldA = 0.5 + 0.5 * sin(w2.x * 1.85 + w2.y * 1.55 + t * 0.22);
  float foldB = 0.5 + 0.5 * cos(w2.y * 2.35 - w1.x * 1.35 - t * 0.18);
  float silk = pow(clamp(foldA * 0.6 + foldB * 0.4, 0.0, 1.0), 1.9);
  float filament = pow(1.0 - abs(sin(w2.x * 1.75 + w2.y * 1.35 + t * 0.18)), 8.0);

  float travel = smoothstep(0.15, 0.44, p);
  float upDecay = mix(5.2, 2.65, travel);
  float silkDecay = mix(4.2, 1.85, travel);
  float haloDecay = mix(13.5, 9.5, travel);

  float aboveMask = smoothstep(-0.03, 0.045, dist);
  float upFade = exp(-max(0.0, dist) * upDecay);
  float upperSilk = aboveMask * exp(-max(0.0, dist) * silkDecay) * (0.4 + silk * 0.88);

  float rimSharp = exp(-abs(dist) * 32.0) * (0.58 + 0.42 * bell);
  float rimHalo  = exp(-abs(dist) * haloDecay) * (0.45 + 0.55 * bell);
  float focusX   = exp(-pow((uv.x - mouse.x) * 2.4, 2.0));
  float rimGleam = rimSharp * (0.76 + 0.62 * focusX);

  float sideVig = mix(0.48 + 0.52 * exp(-pow((uv.x - 0.5) * 1.28, 2.0)), 1.0, travel * 0.72);
  float topCalm = mix(smoothstep(0.34, 0.14, uv.y), 1.0, travel);

  vec3 cDeep   = vec3(0.032, 0.088, 0.235);
  vec3 cCobalt = vec3(0.039, 0.518, 1.000);
  vec3 cIce    = vec3(0.620, 0.840, 1.000);

  // Rest-only volumetric rays (2 soft shafts) & low mist rising from the cobalt wave crest.
  // Dissolves smoothly as scroll begins (travel -> 1) and keeps headline + Join Waitlist crisp.
  float restWeight = (1.0 - travel) * (1.0 - smoothstep(0.0, 0.25, morph));
  vec3 rayMistCol = vec3(0.0);
  if (restWeight > 0.001 && dist > -0.02) {
    float h = max(0.0, dist);
    float dx = (uv.x - center) * min(aspect, 1.35);

    float sway1 = sin(tSec * 0.22) * 0.018;
    float sway2 = cos(tSec * 0.19 + 1.4) * 0.016;
    float r1 = dx - (-0.06 - h * 0.34 + sway1);
    float r2 = dx - ( 0.08 + h * 0.40 + sway2);
    float w1 = 0.075 + h * 0.24;
    float w2 = 0.085 + h * 0.28;
    float beam1 = exp(-(r1 * r1) / (2.0 * w1 * w1)) * exp(-h * 1.45);
    float beam2 = exp(-(r2 * r2) / (2.0 * w2 * w2)) * exp(-h * 1.55);

    float mistTex = 0.58 + 0.42 * silk;
    float softRays = (beam1 * 0.92 + beam2 * 0.78) * mistTex;
    float upperVeil = exp(-h * 2.85) * exp(-dx * dx * 1.85) * (0.45 + 0.55 * silk);

    float rayEnv = smoothstep(-0.01, 0.08, dist) * smoothstep(1.02, 0.76, uv.y);
    vec2 ctaDelta = vec2((uv.x - 0.5) / 0.24, (uv.y - 0.40) / 0.12);
    vec2 titleDelta = vec2((uv.x - 0.5) / 0.34, (uv.y - 0.62) / 0.19);
    float centerClear =
      (1.0 - 0.84 * exp(-dot(ctaDelta, ctaDelta))) *
      (1.0 - 0.82 * exp(-dot(titleDelta, titleDelta)));

    rayMistCol += cDeep * upperVeil * 0.14;
    rayMistCol += mix(cDeep, cCobalt, 0.62) * softRays * 0.28;
    rayMistCol += cIce * softRays * filament * 0.11;
    rayMistCol *= rayEnv * centerClear * restWeight;
  }

  vec3 colGlow = vec3(0.0);
  colGlow += cDeep * upperSilk * sideVig * 0.96;
  colGlow += cCobalt * rimHalo * (0.56 + silk * 0.42) * sideVig;
  colGlow += cCobalt * upFade * aboveMask * silk * 0.34 * sideVig;
  colGlow += cIce * filament * upFade * aboveMask * sideVig * 0.24;
  colGlow += mix(cCobalt, cIce, 0.62) * rimGleam * 0.78;
  colGlow *= mix(0.0, 1.0, topCalm);
  colGlow += rayMistCol;

  float underColorFade = 1.0 - smoothstep(0.0, 0.085, -dist);
  vec3 col = colGlow * underColorFade;

  float seamCover = smoothstep(0.022, 0.002, dist) * (1.0 - smoothstep(0.09, 0.24, -dist));
  float glowAlpha = clamp(max(col.r, max(col.g, col.b)) * 1.08, 0.0, 1.0);
  float alpha = clamp(max(seamCover, glowAlpha), 0.0, 1.0) * smoothstep(0.0, 0.002, p);
  return vec4(col, alpha);
}
`;

// Shared analytic silk warp (zero loops, zero noise -> bit-for-bit continuous at s == 1.0 across Morph A & Morph B)
const SHARED_STAGE1_GLSL = `
float analyticWarp(vec2 p, float t) {
  return 0.5
    + 0.24 * sin(p.x * 2.2 + t * 0.28) * cos(p.y * 2.6 - t * 0.22)
    + 0.14 * cos((p.x - p.y) * 3.1 + t * 0.20);
}
`;

// ============================================================================
// SHADER 1: HERO_FRAG (~100 lines, ZERO loops, ZERO fbm -> compiles in ~5-10ms)
// ============================================================================
const HERO_FRAG = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uReveal;
uniform float uCenter;
uniform float uIntensity;
uniform vec2 uMouse;

${HERO_WAVE_GLSL}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(1.0, uRes.y);
  vec4 hw = heroWaveUnified(uv, aspect, uTime, uMouse, uReveal, uCenter, 0.0);
  float n = (hash12(gl_FragCoord.xy + fract(uTime * 11.7)) - 0.5) * (4.5 / 255.0);
  float aOut = hw.a * uIntensity;
  vec3 outRgb = clamp((hw.rgb + n * hw.a) * uIntensity, 0.0, aOut);
  gl_FragColor = vec4(outRgb, aOut);
}
`;

// ============================================================================
// SHADER 2: MORPH_A_FRAG (Hero -> Circle -> Twin Horizons, s in [0..1])
// ZERO loops, ZERO fbm/noise, ZERO Stage 2/3 -> compiles in ~15-25ms (zero freeze!)
// ============================================================================
const MORPH_A_FRAG = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uReveal;
uniform float uCenter;
uniform float uStage;
uniform float uMorph;
uniform float uIntensity;
uniform float uVelocity;
uniform vec2 uMouse;

${HERO_WAVE_GLSL}
${SHARED_STAGE1_GLSL}

vec4 segmentA(vec2 p, float t, float warp, float s, float morph) {
  float x = p.x;
  float waveW1 = (warp - 0.5) * 0.095;
  float spread1 = 0.255 * (1.0 - exp(-x * x * 1.85));
  float drift1 = 0.024 * sin(x * 2.5 - t * 0.72);
  float yA1 =  spread1 + drift1 + waveW1;
  float yB1 = -spread1 - drift1 * 0.72 + waveW1 * 0.82;

  float spread2 = 0.335 * (1.0 - exp(-x * x * 1.35));
  float yA2_1 =  spread2 + 0.020 * cos(x * 3.1 + t * 0.55) + waveW1 * 1.15;
  float yB2_1 = -spread2 - 0.020 * cos(x * 2.9 - t * 0.50) + waveW1 * 0.95;

  float inwardPulse1 = 0.58 + 0.42 * sin(abs(x) * 5.2 + t * 1.45);
  float meet1 = exp(-x * x * 4.2);
  float hFade1 = exp(-x * x * 0.46);
  float anamorphic1 = exp(-abs(p.y - waveW1 * 0.4) * 36.0) * exp(-x * x * 1.85) * 0.30;
  float vPrism1 = exp(-abs(x) * 30.0) * exp(-p.y * p.y * 14.0) * 0.20;

  float s01 = clamp(s, 0.0, 1.0);
  float m = clamp(morph, 0.0, 1.0);
  float mSmooth = m;

  vec2 q = p * vec2(0.84, 1.05);
  float baseR = mix(0.430, 0.455, mSmooth);
  float apexY = mix(0.371, 0.455, mSmooth);
  float centerY = (apexY - baseR) * (1.0 - s01);

  float mid1 = (yA1 + yB1) * 0.5 * 1.05;
  float half1 = abs(yA1 - yB1) * 0.5 * 1.05;
  float mid2 = (yA2_1 + yB2_1) * 0.5 * 1.05;
  float half2 = abs(yA2_1 - yB2_1) * 0.5 * 1.05;

  float xPinch = 1.0 - pow(s01, 1.25);
  vec2 cq = vec2(q.x * xPinch, q.y - centerY - mid1 * s01);
  float rRaw = length(cq);
  float a = atan(q.y - centerY, q.x);
  float arcDist = abs(atan(q.x, q.y - centerY));

  float ringR = baseR + 0.015 * sin(a * 2.0 - t * 0.48) * mSmooth * (1.0 - s01)
    + (warp - 0.5) * 0.056 * (0.25 + 0.75 * mSmooth) * (1.0 - s01);

  float dScale = mix(1.0, 1.05, s01);
  float RMorph = mix(ringR, half1, s01);
  float dMain = abs(rRaw - RMorph) / dScale;
  float dOpp  = (rRaw + RMorph) / dScale;

  vec2 cq2 = vec2(q.x * xPinch, q.y - centerY - mid2 * s01);
  float rRaw2 = length(cq2);
  float RMorph2 = mix(ringR + 0.082, half2, s01);
  float dOuter = abs(rRaw2 - RMorph2) / dScale;
  float dOuterOpp = (rRaw2 + RMorph2) / dScale;
  float dInner = abs(rRaw - (ringR - 0.068)) / dScale;

  float maxArc = mix(0.98, 3.26, smoothstep(0.06, 0.90, m));
  float arcMask = mix(
    mix(smoothstep(maxArc + 0.22, maxArc - 0.16, arcDist), 1.0, smoothstep(0.86, 0.97, m)),
    1.0,
    smoothstep(0.0, 0.12, s01)
  );

  float apexGlow = pow(0.5 + 0.5 * cos(arcDist), 2.2) * 0.65;
  float glow1 = mix(apexGlow, pow(0.5 + 0.5 * cos(a - t * 0.52), 3.0), mSmooth);
  float glow2 = pow(0.5 + 0.5 * cos(a - t * 0.52 + 3.14159), 4.0) * 0.52 * mSmooth;
  float shimmer = 0.5 + 0.5 * cos(a * 3.0 + t * 0.35);

  float closingPhase = smoothstep(0.12, 0.30, m) * (1.0 - smoothstep(0.84, 0.96, m)) * (1.0 - smoothstep(0.0, 0.1, s01));
  float tipAngle = clamp(maxArc, 0.0, 3.14159);
  vec2 tipR = vec2(sin(tipAngle), cos(tipAngle)) * baseR;
  vec2 tipL = vec2(-sin(tipAngle), cos(tipAngle)) * baseR;
  float dTip = min(length(cq - tipR), length(cq - tipL));
  float cometAura = exp(-dTip * 12.0) * 0.42 * closingPhase;
  float cometCore = (exp(-dTip * 24.0) * 0.58 + exp(-dTip * 68.0) * 0.85) * closingPhase;

  float fusePeak = smoothstep(0.78, 0.90, m) * (1.0 - smoothstep(0.91, 1.0, m)) * (1.0 - smoothstep(0.0, 0.1, s01));
  vec2 fusePt = cq - vec2(0.0, -baseR);
  float fuseCore = exp(-length(fusePt) * 16.0) * fusePeak * 0.34;
  float fuseAnamorphic = exp(-abs(fusePt.y) * 48.0) * exp(-fusePt.x * fusePt.x * 18.0) * fusePeak * 0.32;
  float shockR = baseR + (m - 0.84) * 0.30;
  float shockRing = exp(-abs(rRaw - shockR) * 38.0) * smoothstep(0.84, 0.89, m) * (1.0 - smoothstep(0.92, 1.0, m)) * (1.0 - smoothstep(0.0, 0.1, s01)) * 0.35;

  float causticCircle = exp(-dMain * 7.2) * pow(0.5 + 0.5 * sin(rRaw * 50.0 - t * 1.15 + warp * 4.5), 3.0)
    * (0.24 + 0.38 * glow1) * arcMask * smoothstep(0.15, 0.75, m) * (1.0 - s01);
  float between1 = smoothstep(yA1 + 0.05, yA1 - 0.02, p.y) * smoothstep(yB1 - 0.05, yB1 + 0.02, p.y);
  float ripple1 = pow(0.5 + 0.5 * sin(p.y * 46.0 - t * 1.1 + warp * 4.5), 3.0) * between1 * hFade1 * s01;

  float env = mix(arcMask, hFade1, s01);
  float echoFade = mix(smoothstep(0.45, 0.95, m), 1.0, s01);

  float mainAuraW = mix(0.44 + 0.42 * glow1 + 0.22 * glow2, 0.34, s01);
  float mainCobaltW = mix(0.50 + 0.62 * glow1 + glow2, (0.36 + 0.14 * meet1) * inwardPulse1, s01);
  float mainIceW = mix(0.38 + 1.05 * glow1 + 0.58 * glow2, (0.38 + 0.24 * meet1) * inwardPulse1, s01);
  float outerAuraW = mix(0.18 + 0.16 * shimmer, 0.20, s01);
  float outerCobaltW = mix(0.20 + 0.22 * glow1, 0.24, s01);
  float outerIceW = mix(0.12 + 0.24 * glow2, 0.24, s01);

  float focalIgnite = smoothstep(0.35, 0.96, s01);
  float centerBloom = exp(-length(p * vec2(0.75, 2.1)) * 3.6) * 0.32 * focalIgnite;

  float auraD = mix(5.0, 6.5, s01);
  float outerAuraD = mix(7.5, 8.8, s01);
  float aura =
    (exp(-dMain * auraD) + s01 * exp(-dOpp * auraD)) * mainAuraW * env +
    (exp(-dOuter * outerAuraD) + s01 * exp(-dOuterOpp * outerAuraD)) * outerAuraW * env * echoFade +
    causticCircle * 0.42 + centerBloom + cometAura + fuseCore * 0.65 + shockRing * 0.28;

  float cobaltD = mix(17.5, 20.0, s01);
  float outerCobaltD = mix(24.0, 25.0, s01);
  float cobalt =
    (exp(-dMain * cobaltD) + s01 * exp(-dOpp * cobaltD)) * mainCobaltW * env +
    (exp(-dOuter * outerCobaltD) + s01 * exp(-dOuterOpp * outerCobaltD)) * outerCobaltW * env * echoFade +
    causticCircle * 0.52 + ripple1 * 0.26 + anamorphic1 * 0.45 * focalIgnite +
    cometCore * 0.72 + (fuseCore * 0.75 + fuseAnamorphic * 0.72) + shockRing * 0.45;

  float outerIceD = mix(92.0, 96.0, s01);
  float ice =
    exp(-dMain * mix(76.0, 84.0, s01)) * mainIceW * env +
    exp(-dInner * 98.0) * (0.16 + 0.34 * glow1) * arcMask * echoFade * (1.0 - s01) +
    (exp(-dOuter * outerIceD) + s01 * exp(-dOuterOpp * outerIceD)) * outerIceW * env * echoFade +
    (anamorphic1 * 0.58 + vPrism1 * 0.80) * focalIgnite +
    cometCore * 0.82 + (fuseCore * 0.78 + fuseAnamorphic * 0.95) + shockRing * 0.35;

  float fringe =
    (exp(-abs(dMain - 0.022) * 22.0) + s01 * exp(-abs(dOpp - 0.022) * 22.0)) *
    mix((0.34 + 0.38 * glow1) * smoothstep(0.25, 0.85, m), 0.32, s01) * env;

  return vec4(aura, cobalt, ice, fringe);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(1.0, uRes.y);
  float t = uTime;
  float m = clamp(uMorph, 0.0, 1.0);
  float s = clamp(uStage, 0.0, 1.0);

  vec2 mOff = (uMouse - 0.5) * vec2(0.11, 0.07) * smoothstep(0.05, 0.65, m);
  float portraitScale = aspect < 1.0 ? mix(1.0, 1.18 / max(aspect, 0.45), smoothstep(1.0, 0.78, aspect)) : 1.0;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5) * portraitScale - mOff;

  float warp = analyticWarp(p, t);
  vec4 field = segmentA(p, t, warp, s, m);
  float surge = 1.0 + clamp(uVelocity, 0.0, 1.0) * 0.20 * smoothstep(0.25, 0.8, m);

  vec3 cDeep   = vec3(0.032, 0.088, 0.235);
  vec3 cIndigo = vec3(0.085, 0.160, 0.520);
  vec3 cCobalt = vec3(0.039, 0.518, 1.000);
  vec3 cIce    = vec3(0.640, 0.855, 1.000);

  vec3 sculptCol = vec3(0.0);
  sculptCol += cDeep * field.x * 1.08;
  sculptCol += cIndigo * field.w * 0.34;
  sculptCol += cCobalt * field.y * 0.86 * surge;
  sculptCol += mix(cCobalt, cIce, 0.68) * field.z * 0.78 * surge;

  float centerCalm = mix(0.76, 1.0, smoothstep(0.04, 0.38, length(p * vec2(0.84, 1.22))));
  sculptCol *= centerCalm;
  float edgeVignette = smoothstep(1.26, 0.24, length((uv - 0.5) * vec2(1.12, 1.32)));
  sculptCol *= edgeVignette;
  sculptCol = sculptCol / (1.0 + sculptCol * 0.30);

  vec3 col = sculptCol;
  float alpha = clamp(max(sculptCol.r, max(sculptCol.g, sculptCol.b)) * 1.08, 0.0, 1.0);
  if (m < 0.58 && s < 0.05) {
    vec4 hw = heroWaveUnified(uv, aspect, t, uMouse, uReveal, uCenter, m);
    float morphBlend = smoothstep(0.0, 0.56, m);
    col = mix(hw.rgb, sculptCol, morphBlend);
    alpha = mix(hw.a, alpha, morphBlend);
  }

  col *= uIntensity;
  alpha = clamp(alpha * uIntensity, 0.0, 1.0);
  float grain = (hash12(gl_FragCoord.xy + fract(t * 17.1)) - 0.5) * (4.5 / 255.0) * uIntensity;
  vec3 outRgb = clamp(col + grain * alpha, 0.0, alpha);
  gl_FragColor = vec4(outRgb, alpha);
}
`;

// ============================================================================
// SHADER 3: MORPH_B_FRAG (Twin Horizons -> Liquid Silk -> Branching Streams, s in [1..3])
// Compiled lazily ONLY once user reaches Feature 01 (morph > 0.65) -> ~25ms compile!
// ============================================================================
const MORPH_B_FRAG = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uStage;
uniform float uIntensity;
uniform float uVelocity;
uniform vec2 uMouse;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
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

float fbm2(vec2 p) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  return 0.64 * noise(p) + 0.36 * noise(rot * p * 2.03 + vec2(4.7, 1.9));
}

${SHARED_STAGE1_GLSL}

vec4 segmentB(vec2 p, float t, float warp, float s) {
  float x = p.x;
  float waveW1 = (warp - 0.5) * 0.095;
  float spread1 = 0.255 * (1.0 - exp(-x * x * 1.85));
  float drift1 = 0.024 * sin(x * 2.5 - t * 0.72);
  float yA1 =  spread1 + drift1 + waveW1;
  float yB1 = -spread1 - drift1 * 0.72 + waveW1 * 0.82;

  float spread2 = 0.335 * (1.0 - exp(-x * x * 1.35));
  float yA2_1 =  spread2 + 0.020 * cos(x * 3.1 + t * 0.55) + waveW1 * 1.15;
  float yB2_1 = -spread2 - 0.020 * cos(x * 2.9 - t * 0.50) + waveW1 * 0.95;

  float inwardPulse1 = 0.58 + 0.42 * sin(abs(x) * 5.2 + t * 1.45);
  float meet1 = exp(-x * x * 4.2);
  float hFade1 = exp(-x * x * 0.46);
  float anamorphic1 = exp(-abs(p.y - waveW1 * 0.4) * 36.0) * exp(-x * x * 1.85) * 0.30;
  float vPrism1 = exp(-abs(x) * 30.0) * exp(-p.y * p.y * 14.0) * 0.20;

  float s12 = clamp(s - 1.0, 0.0, 1.0);
  float s23 = clamp(s - 2.0, 0.0, 1.0);

  float breath2 = 0.88 + 0.12 * sin(t * 0.52);
  float f1 = 0.5;
  float f2 = 0.5;
  float f3 = 0.5;
  float ridge1 = 0.0;
  float ridge2 = 0.0;
  if (s12 > 0.001 && s23 < 0.999) {
    vec2 sp = p * vec2(1.10, 1.30);
    f1 = fbm2(sp * 1.55 + vec2(t * 0.11, -t * 0.065));
    f2 = fbm2(sp * 2.25 + vec2(f1 * 1.85 - t * 0.085, t * 0.075));
    f3 = noise(sp * 3.10 + vec2(-f2 * 1.4 + t * 0.06, f1 * 1.2));
    ridge1 = pow(clamp(1.0 - abs(f2 - 0.52) * 5.2, 0.0, 1.0), 3.0);
    ridge2 = pow(clamp(1.0 - abs(f3 - 0.48) * 6.0, 0.0, 1.0), 4.0);
  }

  float yA2s   = 0.22 * sin(x * 1.45 + t * 0.42 + f1 * 2.3) + 0.15;
  float yB2s   = 0.19 * sin(x * 1.25 - t * 0.35 + f2 * 2.5) - 0.17;
  float yA2_2s = 0.16 * sin(x * 2.35 - t * 0.48 + f3 * 2.1) + 0.06;
  float yB2_2s = 0.14 * cos(x * 1.95 + t * 0.28 + warp * 2.6) - 0.01;
  float vMask2 = exp(-x * x * 0.38) * exp(-p.y * p.y * 1.05);

  float w3 = (warp - 0.5) * 0.052;
  float fork1 = smoothstep(-0.24, 0.62, x);
  float c1 = fork1 * fork1 * (3.0 - 2.0 * fork1);
  float sep1 = 0.25 * c1;
  float fork2 = smoothstep(0.14, 0.92, x);
  float c2 = fork2 * fork2 * (3.0 - 2.0 * fork2);
  float sep2 = 0.14 * c2;

  float flowA = 0.017 * sin(x * 3.1 - t * 0.85);
  float flowB = 0.017 * sin(x * 2.7 - t * 0.75 + 1.8);
  float yA3   =  sep1 + flowA + w3 * (0.35 + 0.65 * fork1);
  float yB3   = -sep1 + flowB + w3 * (0.35 + 0.65 * fork1);
  float yA2_3 =  sep1 + sep2 + flowA * 0.8 + w3 * 0.9;
  float yB2_3 = -sep1 - sep2 + flowB * 0.8 + w3 * 0.9;

  float pulseA3  = 0.50 + 0.50 * sin(x * 4.0 - t * 1.45);
  float pulseB3  = 0.50 + 0.50 * sin(x * 4.0 - t * 1.45 - 1.9);
  float pulseA2_3 = 0.45 + 0.55 * sin(x * 4.6 - t * 1.65 - 0.9);
  float pulseB2_3 = 0.45 + 0.55 * sin(x * 4.6 - t * 1.65 - 2.8);

  float node0 = exp(-length(p - vec2(-0.18, w3 * 0.35)) * 6.5);
  float nodeA = exp(-length(p - vec2(0.18, sep1 * 0.52 + w3 * 0.6)) * 8.5);
  float nodeB = exp(-length(p - vec2(0.18, -sep1 * 0.52 + w3 * 0.6)) * 8.5);
  float nodes3 = node0 * 0.62 + (nodeA + nodeB) * 0.36;

  float xFade3 = smoothstep(-1.18, -0.45, x) * smoothstep(1.22, 0.58, x);
  float subMask3 = smoothstep(0.06, 0.35, x) * smoothstep(1.22, 0.62, x);

  float yA  = mix(mix(yA1,   yA2s,   s12), yA3,   s23);
  float yB  = mix(mix(yB1,   yB2s,   s12), yB3,   s23);
  float yA2 = mix(mix(yA2_1, yA2_2s, s12), yA2_3, s23);
  float yB2 = mix(mix(yB2_1, yB2_2s, s12), yB2_3, s23);

  float dA  = abs(p.y - yA);
  float dB  = abs(p.y - yB);
  float dA2 = abs(p.y - yA2);
  float dB2 = abs(p.y - yB2);
  float dMin = min(dA, dB);

  float w1Only = 1.0 - s12;
  float w2Only = s12 * (1.0 - s23);
  float w3Only = s23;

  float mainEnv = mix(mix(hFade1, vMask2, s12), xFade3, s23);
  float subEnv  = mix(mix(hFade1, vMask2, s12), subMask3, s23);

  float pA = mix(mix(inwardPulse1, 0.72 + 0.28 * f2, s12), 0.55 + 0.45 * pulseA3, s23);
  float pB = mix(mix(inwardPulse1, 0.72 + 0.28 * f2, s12), 0.55 + 0.45 * pulseB3, s23);
  float pA2 = mix(mix(1.0, 0.68 + 0.32 * f2, s12), pulseA2_3, s23);
  float pB2 = mix(mix(1.0, 0.68 + 0.32 * f2, s12), pulseB2_3, s23);

  float between1 = smoothstep(yA1 + 0.05, yA1 - 0.02, p.y) * smoothstep(yB1 - 0.05, yB1 + 0.02, p.y);
  float ripple1 = pow(0.5 + 0.5 * sin(p.y * 46.0 - t * 1.1 + warp * 4.5), 3.0) * between1 * hFade1 * w1Only;

  float auraDecay = mix(mix(6.5, 4.8, s12), 6.5, s23);
  float cobaltDecay = mix(mix(20.0, 15.5, s12), 20.0, s23);
  float iceDecay = mix(mix(84.0, 72.0, s12), 84.0, s23);

  float aura =
    (exp(-dA * auraDecay) * mix(1.0, pA, s23) + exp(-dB * auraDecay) * mix(1.0, pB, s23)) * 0.34 * mix(1.0, breath2, w2Only) * mainEnv +
    (exp(-dA2 * 8.8) + exp(-dB2 * 8.8)) * mix(0.20, 0.18, s23) * subEnv +
    exp(-length(p * vec2(0.75, 2.1)) * 3.6) * 0.32 * w1Only +
    ridge1 * 0.24 * vMask2 * w2Only +
    nodes3 * 0.55 * w3Only;

  float cobaltBoost = mix(mix(0.36 + 0.14 * meet1, 0.58, s12), 0.56, s23);
  float cobalt =
    (exp(-dA * cobaltDecay) * pA + exp(-dB * cobaltDecay) * pB) * cobaltBoost * mainEnv +
    (exp(-dA2 * 25.0) * pA2 + exp(-dB2 * 25.0) * pB2) * mix(0.24, 0.32, s12) * subEnv +
    (anamorphic1 * 0.45 + ripple1 * 0.26) * w1Only +
    ridge1 * 0.32 * vMask2 * w2Only +
    nodes3 * 0.48 * w3Only;

  float iceBoost = mix(mix(0.38 + 0.24 * meet1, 0.64, s12), 0.84, s23);
  float ice =
    exp(-dMin * iceDecay) * iceBoost * mix(inwardPulse1, 0.5 * (pA + pB), s12) * mainEnv +
    (exp(-dA2 * 96.0) * pA2 + exp(-dB2 * 96.0) * pB2) * mix(0.24, 0.42, s12) * subEnv +
    (anamorphic1 * 0.58 + vPrism1 * 0.80) * w1Only +
    ridge2 * 0.34 * vMask2 * w2Only +
    (pow(node0, 2.6) * 0.72 + (pow(nodeA, 2.8) + pow(nodeB, 2.8)) * 0.42) * w3Only;

  float fringe =
    (exp(-abs(dA - 0.022) * 22.0) + exp(-abs(dB - 0.022) * 22.0)) * 0.32 * mainEnv;

  return vec4(aura, cobalt, ice, fringe);
}

float floatingMotes(vec2 p, float t, float auraWeight) {
  float m = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 r = hash22(vec2(fi * 9.17, 4.31));
    vec2 mp = vec2(
      (r.x - 0.5) * 1.65 + sin(t * (0.18 + r.y * 0.14) + fi * 2.3) * 0.12,
      (r.y - 0.5) * 0.92 + cos(t * (0.16 + r.x * 0.12) + fi * 1.7) * 0.09
    );
    float d = length(p - mp);
    float twinkle = 0.45 + 0.55 * sin(t * (0.9 + r.x * 1.1) + fi * 3.7);
    float size = 0.0028 + r.y * 0.0032;
    m += exp(-d / size) * twinkle * 0.42;
  }
  return m * (0.28 + 0.72 * clamp(auraWeight, 0.0, 1.0));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(1.0, uRes.y);
  float t = uTime;
  float s = clamp(uStage, 1.0, 3.0);

  vec2 mOff = (uMouse - 0.5) * vec2(0.11, 0.07);
  float portraitScale = aspect < 1.0 ? mix(1.0, 1.18 / max(aspect, 0.45), smoothstep(1.0, 0.78, aspect)) : 1.0;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5) * portraitScale - mOff;

  float warp = analyticWarp(p, t);
  vec4 field = segmentB(p, t, warp, s);
  float surge = 1.0 + clamp(uVelocity, 0.0, 1.0) * 0.20;

  vec3 cDeep   = vec3(0.032, 0.088, 0.235);
  vec3 cIndigo = vec3(0.085, 0.160, 0.520);
  vec3 cCobalt = vec3(0.039, 0.518, 1.000);
  vec3 cIce    = vec3(0.640, 0.855, 1.000);

  vec3 sculptCol = vec3(0.0);
  sculptCol += cDeep * field.x * 1.08;
  sculptCol += cIndigo * field.w * 0.34;
  sculptCol += cCobalt * field.y * 0.86 * surge;
  sculptCol += mix(cCobalt, cIce, 0.68) * field.z * 0.78 * surge;

  float motes = floatingMotes(p, t, field.x + field.y);
  sculptCol += mix(cCobalt, cIce, 0.65) * motes * 0.52;

  float centerCalm = mix(0.76, 1.0, smoothstep(0.04, 0.38, length(p * vec2(0.84, 1.22))));
  sculptCol *= centerCalm;
  float edgeVignette = smoothstep(1.26, 0.24, length((uv - 0.5) * vec2(1.12, 1.32)));
  sculptCol *= edgeVignette;
  sculptCol = sculptCol / (1.0 + sculptCol * 0.30);

  vec3 col = sculptCol * uIntensity;
  float alpha = clamp(max(sculptCol.r, max(sculptCol.g, sculptCol.b)) * 1.08 * uIntensity, 0.0, 1.0);
  float grain = (hash12(gl_FragCoord.xy + fract(t * 17.1)) - 0.5) * (4.5 / 255.0) * uIntensity;
  vec3 outRgb = clamp(col + grain * alpha, 0.0, alpha);
  gl_FragColor = vec4(outRgb, alpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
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

interface ProgramHandle {
  prog: WebGLProgram;
  fs: WebGLShader;
  uRes: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uReveal: WebGLUniformLocation | null;
  uCenter: WebGLUniformLocation | null;
  uStage: WebGLUniformLocation | null;
  uMorph: WebGLUniformLocation | null;
  uIntensity: WebGLUniformLocation | null;
  uVelocity: WebGLUniformLocation | null;
  uMouse: WebGLUniformLocation | null;
}

export interface StoryLightStateRef {
  reveal: number;
  center: number;
  stage: number;
  morph: number;
  intensity: number;
  velocity: number;
  mx: number;
  my: number;
}

export function StoryLightFieldCanvas({
  stateRef,
  onReady,
  className = "",
}: {
  stateRef: React.RefObject<StoryLightStateRef>;
  onReady?: () => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const notifyReady = () => {
      onReadyRef.current?.();
    };

    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
    });
    if (!gl) {
      notifyReady();
      return;
    }

    // 1) Compile HERO_FRAG + kick off MORPH_A and MORPH_B together so ALL 4 features are 100% ready before reveal
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const heroFs = compileShader(gl, gl.FRAGMENT_SHADER, HERO_FRAG);
    const heroProg = vs && heroFs ? gl.createProgram() : null;
    if (!vs || !heroFs || !heroProg) {
      notifyReady();
      return;
    }

    gl.attachShader(heroProg, vs);
    gl.attachShader(heroProg, heroFs);
    gl.linkProgram(heroProg);
    if (!gl.getProgramParameter(heroProg, gl.LINK_STATUS)) {
      notifyReady();
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    const bindQuad = (p: WebGLProgram) => {
      const loc = gl.getAttribLocation(p, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    };

    const makeHandle = (prog: WebGLProgram, fs: WebGLShader): ProgramHandle => ({
      prog,
      fs,
      uRes: gl.getUniformLocation(prog, "uRes"),
      uTime: gl.getUniformLocation(prog, "uTime"),
      uReveal: gl.getUniformLocation(prog, "uReveal"),
      uCenter: gl.getUniformLocation(prog, "uCenter"),
      uStage: gl.getUniformLocation(prog, "uStage"),
      uMorph: gl.getUniformLocation(prog, "uMorph"),
      uIntensity: gl.getUniformLocation(prog, "uIntensity"),
      uVelocity: gl.getUniformLocation(prog, "uVelocity"),
      uMouse: gl.getUniformLocation(prog, "uMouse"),
    });

    const heroHandle = makeHandle(heroProg, heroFs);
    gl.useProgram(heroProg);
    bindQuad(heroProg);

    const parallelExt = gl.getExtension("KHR_parallel_shader_compile") as {
      COMPLETION_STATUS_KHR: number;
    } | null;

    let activeProg: WebGLProgram = heroProg;
    let curW = 1;
    let curH = 1;

    // Lazy async compiler helper for compact MORPH_A (~20ms) and MORPH_B (~25ms)
    const createLazyStage = (src: string) => {
      let fs: WebGLShader | null = null;
      let pending: WebGLProgram | null = null;
      let ready: ProgramHandle | null = null;

      const start = () => {
        if (ready || pending || gl.isContextLost()) return;
        const s = gl.createShader(gl.FRAGMENT_SHADER);
        if (!s) return;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        const p = gl.createProgram();
        if (!p) {
          gl.deleteShader(s);
          return;
        }
        gl.attachShader(p, vs);
        gl.attachShader(p, s);
        gl.linkProgram(p);
        fs = s;
        pending = p;
      };

      const poll = (forceSync: boolean): ProgramHandle | null => {
        if (ready) return ready;
        if (gl.isContextLost()) return null;
        if (!pending) start();
        if (!pending) return null;
        if (parallelExt && !forceSync) {
          if (!gl.getProgramParameter(pending, parallelExt.COMPLETION_STATUS_KHR)) {
            return null;
          }
        }
        const p = pending;
        pending = null;
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) || !fs) {
          gl.deleteProgram(p);
          return null;
        }
        ready = makeHandle(p, fs);
        gl.useProgram(p);
        bindQuad(p);
        gl.uniform2f(ready.uRes, curW, curH);
        activeProg = p;
        return ready;
      };

      const dispose = () => {
        const p = ready?.prog ?? pending;
        if (p) {
          gl.detachShader(p, vs);
          if (fs) gl.detachShader(p, fs);
          gl.deleteProgram(p);
        }
        if (fs) gl.deleteShader(fs);
      };

      return {
        start,
        poll,
        dispose,
        getReady: () => ready,
        isPending: () => Boolean(pending && !ready),
      };
    };

    const morphA = createLazyStage(MORPH_A_FRAG);
    const morphB = createLazyStage(MORPH_B_FRAG);

    // Pre-compile ALL 4-feature shaders right away while the Hero headline animates in
    morphA.start();
    morphB.start();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mountTime = performance.now();
    const startedMidPage = window.scrollY > 40;
    // Wait at least 320ms when at top so the Hero headline leads first, then all effects glide in smoothly
    const minLeadMs = reduced || startedMidPage ? 0 : 320;
    let visible = true;
    let raf = 0;
    let elapsed = 0.0;
    let lastNow = mountTime;
    let allReady = false;
    let introElapsed = reduced || startedMidPage ? 1 : 0;
    let clearedEmpty = false;

    const resize = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;
      const dprCap = cssW < 640 ? 0.85 : cssW > 1440 ? 0.82 : 0.92;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = Math.max(1, Math.round(cssW * dpr));
      const h = Math.max(1, Math.round(cssH * dpr));
      curW = w;
      curH = h;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(heroHandle.prog);
      gl.uniform2f(heroHandle.uRes, w, h);
      const rA = morphA.getReady();
      if (rA) {
        gl.useProgram(rA.prog);
        gl.uniform2f(rA.uRes, w, h);
      }
      const rB = morphB.getReady();
      if (rB) {
        gl.useProgram(rB.prog);
        gl.uniform2f(rB.uRes, w, h);
      }
      gl.useProgram(activeProg);
    };

    const render = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) * 0.001));
      lastNow = now;

      // Keep canvas clean until ALL 3 shaders (Hero + all 4 features) are 100% compiled & linked
      // and the Hero headline has had its initial 320ms lead beat.
      if (!allReady) {
        const aReady = morphA.poll(!parallelExt);
        const bReady = morphB.poll(!parallelExt);
        if (aReady && bReady && now - mountTime >= minLeadMs) {
          allReady = true;
          notifyReady();
        } else {
          if (!clearedEmpty) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            clearedEmpty = true;
          }
          raf = requestAnimationFrame(render);
          return;
        }
      }

      if (!reduced) {
        elapsed += dt;
        if (introElapsed < 1) {
          // Slow, velvety 1100ms cubic ease-out birth after all shaders are ready
          introElapsed = Math.min(1, introElapsed + Math.min(0.033, dt) / 1.1);
        }
      }

      const introEase = 1 - Math.pow(1 - introElapsed, 3);
      const s = stateRef.current;
      const baseIntensity = s?.intensity ?? 1;
      const intensity = baseIntensity * introEase;
      const baseReveal = s?.reveal ?? 0.145;
      const morph = s?.morph ?? 0;
      const stage = s?.stage ?? 0;
      const heroOnly = morph <= 0.001 && stage <= 0.001;
      const effectiveReveal =
        introEase < 0.999 && heroOnly
          ? baseReveal * (0.62 + 0.38 * introEase)
          : baseReveal;

      if (intensity <= 0.001) {
        if (!clearedEmpty) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          clearedEmpty = true;
        }
        raf = requestAnimationFrame(render);
        return;
      }
      clearedEmpty = false;

      let handle: ProgramHandle = heroHandle;
      if (stage >= 1.0) {
        handle = morphB.getReady() ?? morphA.getReady() ?? heroHandle;
      } else if (!heroOnly) {
        handle = morphA.getReady() ?? heroHandle;
      }

      if (activeProg !== handle.prog) {
        gl.useProgram(handle.prog);
        bindQuad(handle.prog);
        activeProg = handle.prog;
      }
      gl.uniform1f(handle.uTime, elapsed);
      if (handle.uReveal) gl.uniform1f(handle.uReveal, effectiveReveal);
      if (handle.uCenter) gl.uniform1f(handle.uCenter, s?.center ?? 0.5);
      if (handle.uStage) gl.uniform1f(handle.uStage, stage);
      if (handle.uMorph) gl.uniform1f(handle.uMorph, morph);
      gl.uniform1f(handle.uIntensity, intensity);
      if (handle.uVelocity) gl.uniform1f(handle.uVelocity, s?.velocity ?? 0);
      gl.uniform2f(handle.uMouse, s?.mx ?? 0.5, 1.0 - (s?.my ?? 0.5));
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
    if (!document.hidden) {
      raf = requestAnimationFrame(render);
    }

    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
      if (!gl.isContextLost()) {
        gl.useProgram(null);
        gl.detachShader(heroProg, vs);
        gl.detachShader(heroProg, heroFs);
        gl.deleteProgram(heroProg);
        morphA.dispose();
        morphB.dispose();
        gl.deleteShader(vs);
        gl.deleteShader(heroFs);
        if (buf) gl.deleteBuffer(buf);
      }
    };
  }, [stateRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 block h-full w-full ${className}`}
    />
  );
}
