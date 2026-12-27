"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, X } from "lucide-react";

const STORAGE_KEY = "norys_waitlist_email";

export function WaitlistModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [alreadyJoined, setAlreadyJoined] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      setSavedEmail(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    const exitTimer = window.setTimeout(() => setMounted(false), 280);
    return () => window.clearTimeout(exitTimer);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 180);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!mounted) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleaned = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Please enter a valid email address.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned, source: "landing" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        alreadyJoined?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not join the waitlist. Please try again.");
        return;
      }
      setAlreadyJoined(Boolean(data.alreadyJoined));
      setSavedEmail(cleaned);
      try {
        window.localStorage.setItem(STORAGE_KEY, cleaned);
      } catch {
        // Ignore storage failures in restricted contexts
      }
    } catch {
      setError("Connection failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="waitlist-title"
      onClick={onClose}
      className={`fixed inset-0 z-[100] flex items-center justify-center px-4 backdrop-blur-xl transition-all duration-300 ease-out ${
        visible
          ? "bg-black/75 opacity-100"
          : "pointer-events-none bg-black/0 opacity-0"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transitionTimingFunction: visible
            ? "cubic-bezier(0.22, 1, 0.36, 1)"
            : "cubic-bezier(0.4, 0, 1, 1)",
        }}
        className={`relative w-full max-w-[440px] overflow-hidden rounded-[24px] sm:rounded-[28px] border border-white/[0.12] bg-[#090b10]/95 p-6 shadow-[0_32px_100px_-20px_rgba(0,0,0,0.92),0_0_90px_-36px_rgba(10,132,255,0.45)] transition-[opacity,transform,filter] duration-300 sm:p-9 ${
          visible
            ? "translate-y-0 scale-100 opacity-100 blur-0"
            : "translate-y-5 scale-[0.94] opacity-0 blur-[4px]"
        }`}
      >
        {/* Top glass specular hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#64b5ff]/55 to-transparent"
        />

        {/* Soft cobalt top ambient wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full opacity-35 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(10,132,255,0.8) 0%, transparent 72%)",
          }}
        />

        {/* Close button */}
        <button
          type="button"
          aria-label="Close waitlist dialog"
          onClick={onClose}
          className="absolute right-5 top-5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/65 ring-1 ring-white/[0.1] transition-colors duration-200 hover:bg-white/[0.12] hover:text-white"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>

        {savedEmail ? (
          <div className="ios-view-in relative z-10 py-3 text-center">
            <div className="ios-check-pop mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#0a84ff]/15 text-[#64b5ff] ring-1 ring-[#0a84ff]/40">
              <Check className="h-5 w-5" strokeWidth={2.2} />
            </div>
            <h2
              id="waitlist-title"
              style={{
                fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
              }}
              className="mt-5 text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-[#f5f5f7]"
            >
              {alreadyJoined ? "You're already on the list." : "You're on the list."}
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#8e8e93]">
              We&apos;ll send your invite to{" "}
              <span className="text-[#e5e5ea]">{savedEmail}</span> as soon as
              Norys opens.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-7 inline-flex h-[48px] w-full cursor-pointer items-center justify-center rounded-full bg-[#f5f5f7] text-[15px] font-medium text-[#0c0c0e] transition-colors duration-200 hover:bg-white"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="relative z-10">
            <h2
              id="waitlist-title"
              style={{
                fontFamily: '"Orbit Newsreader", var(--font-serif), Georgia, serif',
              }}
              className="pr-8 text-[28px] sm:text-[34px] font-medium leading-[1.04] tracking-[-0.032em] text-[#f5f5f7]"
            >
              Get early{" "}
              <span className="italic font-normal text-[#c8dcff]">access.</span>
            </h2>
            <p className="mt-2.5 sm:mt-3 text-[14px] sm:text-[14.5px] leading-[1.6] text-[#8e8e93]">
              Leave your email and we&apos;ll send an invite as soon as doors
              open.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-6 sm:mt-7 space-y-3.5">
              <div>
                <input
                  ref={inputRef}
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="h-[50px] w-full rounded-2xl border border-white/[0.12] bg-white/[0.04] px-4 text-[16px] sm:text-[15px] text-[#f5f5f7] placeholder:text-white/35 outline-none transition-colors duration-200 focus:border-[#0a84ff]/80 focus:bg-white/[0.06]"
                />
                {error && (
                  <p className="mt-2 text-[13px] text-[#ff6961]">{error}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="group inline-flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#f5f5f7] text-[15px] font-medium text-[#0c0c0e] shadow-[0_12px_36px_-10px_rgba(255,255,255,0.35)] transition-all duration-200 hover:bg-white hover:shadow-[0_16px_44px_-10px_rgba(10,132,255,0.55)] disabled:cursor-not-allowed disabled:opacity-65"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.1} aria-hidden="true" />
                    <span>Joining...</span>
                  </>
                ) : (
                  <>
                    <span>Join Waitlist</span>
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                      strokeWidth={2.1}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
