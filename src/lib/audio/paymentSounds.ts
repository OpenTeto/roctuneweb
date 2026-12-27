"use client";

let sharedCtx: AudioContext | null = null;

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedCtx || sharedCtx.state === "closed") {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

/**
 * Call synchronously inside a user gesture handler (e.g. "Pay" button click)
 * so subsequent async chimes triggered by background polling are not blocked.
 */
export function unlockPaymentAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      // Ignore autoplay resume errors
    });
  }
}

/**
 * Subtle ~18ms iOS-style button tap feedback.
 */
export function playPaymentTap(): void {
  if (isReducedMotion()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1800, now);
    osc.frequency.exponentialRampToValueAtTime(900, now + 0.018);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.022);
  } catch {
    // Audio playback is best-effort
  }
}

/**
 * Apple Pay-inspired clean two-note ascending chime (E6 -> B6).
 */
export function playPaymentSuccessChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 1318.5, start: 0, duration: 0.34, peak: 0.095 },
      { freq: 1975.5, start: 0.095, duration: 0.46, peak: 0.11 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.linearRampToValueAtTime(note.peak, now + note.start + 0.012);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Audio playback is best-effort
  }
}

/**
 * Subtle muted double low thud for expired or failed payment states.
 */
export function playPaymentErrorTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  try {
    const now = ctx.currentTime;
    const pulses = [
      { freq: 240, start: 0, duration: 0.11, peak: 0.085 },
      { freq: 190, start: 0.11, duration: 0.16, peak: 0.09 },
    ];
    for (const pulse of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(pulse.freq, now + pulse.start);

      gain.gain.setValueAtTime(0.0001, now + pulse.start);
      gain.gain.linearRampToValueAtTime(pulse.peak, now + pulse.start + 0.01);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + pulse.start + pulse.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + pulse.start);
      osc.stop(now + pulse.start + pulse.duration + 0.02);
    }
  } catch {
    // Audio playback is best-effort
  }
}
