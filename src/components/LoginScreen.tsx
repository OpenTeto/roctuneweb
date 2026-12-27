"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Info, Loader2 } from "lucide-react";
import { ORBIT_FONTS } from "@/components/ui/orbit-fonts";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import { IosSegmentedControl } from "@/components/IosSegmentedControl";

export type AuthMode = "signin" | "signup";

function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="nl-stage">
      <style>{ORBIT_FONTS}</style>
      <aside className="nl-scene">
        <Link href="/" className="nl-brand">
          Norys
        </Link>
        <div className="nl-scene-copy">
          <p className="nl-scene-title">
            A quiet place for stories <em>that stick.</em>
          </p>
          <p className="nl-scene-sub">
            Characters with a real memory. Stories that never reset.
          </p>
        </div>
      </aside>
      <div className="nl-panel">{children}</div>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

interface LoginScreenProps {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  busy: string | null;
  error: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onGoogle: () => void;
}

export function LoginScreen({
  mode,
  onModeChange,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  busy,
  error,
  onSubmit,
  onGoogle,
}: LoginScreenProps) {
  const [showPassword, setShowPassword] = useState(false);
  const isSignin = mode === "signin";

  return (
    <AuthShell>
      <section className="nl-form" aria-labelledby="nl-title">
        <h1 id="nl-title" className="nl-title">
          {isSignin ? "Sign in" : "Create account"}
        </h1>
        <p className="nl-lede">
          {isSignin
            ? "Pick up where your story left off"
            : "Keep your characters and chats in one place"}
        </p>

        <IosSegmentedControl
          ariaLabel="Authentication mode"
          value={mode}
          onChange={onModeChange}
          options={[
            { value: "signin", label: "Sign in" },
            { value: "signup", label: "Create account" },
          ]}
          className="nl-switch"
        />

        {!isSignin && (
          <p className="nl-note">
            <Info size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Norys is in private preview. New accounts can’t open chat yet.</span>
          </p>
        )}

        <div aria-live="polite">
          {error && (
            <p role="alert" className="nl-error">
              <AlertCircle size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>
                <ErrorNoticeText message={error} />
              </span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onGoogle}
          disabled={busy !== null}
          className="nl-btn nl-btn-secondary"
        >
          {busy === "google" ? (
            <Loader2 size={18} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          ) : (
            <GoogleMark />
          )}
          <span>{busy === "google" ? "Opening Google…" : "Continue with Google"}</span>
        </button>

        <div className="nl-or" aria-hidden="true">
          <span>or</span>
        </div>

        <form onSubmit={onSubmit}>
          <div className="nl-group">
            <div className="nl-row">
              <label htmlFor="nl-email">Email</label>
              <input
                id="nl-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                placeholder="name@example.com"
                className="nl-input"
              />
            </div>
            <div className="nl-row has-action">
              <label htmlFor="nl-password">Password</label>
              <input
                id="nl-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignin ? "current-password" : "new-password"}
                enterKeyHint="go"
                required
                minLength={8}
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder={isSignin ? "Required" : "8 characters or more"}
                className="nl-input"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="nl-eye"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff size={18} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Eye size={18} strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy !== null}
            className="nl-btn nl-btn-primary"
          >
            {busy === "email" && (
              <Loader2 size={18} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            )}
            <span>
              {busy === "email"
                ? isSignin
                  ? "Signing in…"
                  : "Creating account…"
                : isSignin
                  ? "Sign in"
                  : "Create account"}
            </span>
          </button>
        </form>

        <nav className="nl-foot" aria-label="Site">
          <Link href="/" className="nl-link">
            Home
          </Link>
          <Link href="/privacy" className="nl-link">
            Privacy policy
          </Link>
        </nav>
      </section>
    </AuthShell>
  );
}

interface PrivatePreviewScreenProps {
  account: string;
  busy: boolean;
  error: string | null;
  onSignOut: () => void;
}

export function PrivatePreviewScreen({
  account,
  busy,
  error,
  onSignOut,
}: PrivatePreviewScreenProps) {
  return (
    <AuthShell>
      <section className="nl-form" aria-labelledby="nl-title">
        <h1 id="nl-title" className="nl-title">
          Private preview
        </h1>
        <p className="nl-lede">
          Chat access is limited while we prepare the wider release
        </p>

        <div className="nl-group" style={{ marginTop: 24 }}>
          <div className="nl-row">
            <span className="nl-row-label">Account</span>
            <span className="nl-row-value">{account}</span>
          </div>
        </div>

        <div aria-live="polite" style={{ marginTop: error ? 16 : 0 }}>
          {error && (
            <p role="alert" className="nl-error">
              <AlertCircle size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>
                <ErrorNoticeText message={error} />
              </span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          disabled={busy}
          className="nl-btn nl-btn-primary"
        >
          {busy && (
            <Loader2 size={18} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
          )}
          <span>Sign out</span>
        </button>

        <nav className="nl-foot" aria-label="Site">
          <Link href="/" className="nl-link">
            Home
          </Link>
          <Link href="/privacy" className="nl-link">
            Privacy policy
          </Link>
        </nav>
      </section>
    </AuthShell>
  );
}
