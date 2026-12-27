"use client";

import React, { useEffect, useRef, useState } from "react";

const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Flowing liquid-cobalt silk aurora shader with fine 35mm film grain.
// Composed to leave the left typography zone velvety dark obsidian while
// sweeping sculptural luminous cobalt silk folds across the right & horizon.
const FRAG = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uScroll;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// Smooth silk ribbon wave interference (band-free, liquid Apple-wallpaper motion)
vec2 warp(vec2 p, float t) {
  float a = sin(p.y * 1.65 + t * 0.38) * 0.42 + cos(p.x * 1.15 - t * 0.27) * 0.34;
  float b = cos(p.x * 1.55 + t * 0.31) * 0.38 + sin(p.y * 1.25 + t * 0.44) * 0.32;
  return p + vec2(a, b) * 0.55;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(1.0, uRes.y);

  // Normalized centered space with aspect correction
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Gentle fluid pull from damped pointer position
  vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);
  float mDist = length(p - m);
  vec2 mPull = (p - m) * exp(-mDist * 2.1) * 0.14;

  // Scroll arrival gently lifts the horizon fold
  float t = uTime * 0.55;
  vec2 q = p - mPull + vec2(0.0, (1.0 - uScroll) * 0.14);

  // Two-stage domain warp for velvety silk folds
  vec2 w1 = warp(q * 1.35, t);
  vec2 w2 = warp(w1 * 1.15 - vec2(0.3, -0.2), -t * 0.72);

  // Sculptural silk bands
  float fold1 = 0.5 + 0.5 * sin(w2.x * 2.4 + w2.y * 1.7 + t * 0.35);
  float fold2 = 0.5 + 0.5 * cos(w2.y * 3.1 - w1.x * 1.9 - t * 0.28);
  float crest = pow(clamp(fold1 * 0.62 + fold2 * 0.38, 0.0, 1.0), 2.2);

  // Sharp, delicate specular filament along the silk ridge
  float filament = pow(1.0 - abs(sin(w2.x * 2.1 + w2.y * 1.6 + t * 0.3)), 7.5);

  // Directional stage lighting: deep obsidian on upper-left behind typography,
  // rich sweeping cobalt light rising from lower-right & horizon arc
  float rightSweep = smoothstep(-0.18, 0.92, uv.x * 0.78 + (1.0 - uv.y) * 0.42);
  float bottomArc = smoothstep(0.95, 0.05, uv.y);
  float archEnvelope = exp(-pow((uv.x - 0.72) * 1.15, 2.0)) * 0.75 + bottomArc * 0.45;
  float mask = clamp(rightSweep * 0.65 + archEnvelope * 0.52, 0.0, 1.0);

  // Strict Norys palette: obsidian -> midnight sapphire -> electric cobalt -> pearl highlight
  vec3 cVoid     = vec3(0.016, 0.020, 0.032);
  vec3 cIndigo   = vec3(0.043, 0.118, 0.290);
  vec3 cCobalt   = vec3(0.039, 0.518, 1.000);
  vec3 cIce      = vec3(0.540, 0.790, 1.000);

  vec3 col = cVoid;
  col = mix(col, cIndigo, smoothstep(0.08, 0.72, mask * (0.55 + crest * 0.75)));
  col = mix(col, cCobalt, smoothstep(0.28, 0.96, mask * crest * 1.15) * 0.88);
  col += cIce * filament * mask * 0.28;

  // Subtle top-left calm vignette so display serif stays razor-sharp
  float topLeftCalm = smoothstep(0.0, 0.72, length(uv - vec2(0.14, 0.78)));
  col *= mix(0.46, 1.0, topLeftCalm);

  // Fine cinema film grain to eliminate 8-bit banding (matches RisingWaveCanvas)
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 11.3)) - 0.5) * (5.0 / 255.0);
  col = clamp(col + grain, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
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

export function FooterAuroraCanvas({
  scrollProgressRef,
  mouseRef,
}: {
  scrollProgressRef: React.RefObject<number>;
  mouseRef: React.RefObject<{ x: number; y: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);
  const [shouldInit, setShouldInit] = useState(false);

  // Defer WebGL shader compilation until the user approaches the footer so Hero opens at 60fps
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

    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = vs && fs ? gl.createProgram() : null;
    if (!vs || !fs || !prog) {
      setFallback(true);
      return;
    }

    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }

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

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uScroll = gl.getUniformLocation(prog, "uScroll");

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = false;
    let raf = 0;
    let startTime = performance.now();
    const smoothMouse = { x: 0.72, y: 0.35 };

    const resize = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 0.75);
      const w = Math.max(1, Math.round(cssW * dpr));
      const h = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(uRes, w, h);
      }
    };

    resize();

    const render = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;

      const targetMouse = mouseRef.current ?? { x: 0.72, y: 0.35 };
      const k = reduced ? 1 : 0.045;
      smoothMouse.x += (targetMouse.x - smoothMouse.x) * k;
      smoothMouse.y += (targetMouse.y - smoothMouse.y) * k;

      const elapsed = reduced ? 2.4 : (now - startTime) * 0.001;
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, smoothMouse.x, 1.0 - smoothMouse.y);
      gl.uniform1f(uScroll, scrollProgressRef.current ?? 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!reduced) {
        raf = requestAnimationFrame(render);
      }
    };

    const kick = () => {
      if (!visible || document.hidden) return;
      if (!raf) raf = requestAnimationFrame(render);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          resize();
          startTime = performance.now() - 2400;
          kick();
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { rootMargin: "50px 0px" }
    );
    io.observe(canvas);

    const ro = new ResizeObserver(() => {
      resize();
      if (visible) kick();
    });
    ro.observe(canvas);

    const onVisibility = () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!document.hidden && visible) {
        kick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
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
      }
    };
  }, [shouldInit, mouseRef, scrollProgressRef]);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 90% at 85% 88%, rgba(10,132,255,0.42) 0%, rgba(12,34,78,0.45) 45%, #050609 85%)",
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full"
    />
  );
}
