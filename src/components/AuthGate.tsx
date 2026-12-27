"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ID, OAuthProvider } from "appwrite";
import { AlertCircle, Loader2 } from "lucide-react";
import {
  AppUser,
  fetchCurrentAppUser,
  getAppwriteAccount,
  getAppwriteClient,
  isAppwriteConfigured,
  onAuthChanged,
} from "@/lib/appwrite/client";
import { formatAuthError, reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import type { AuthMode } from "@/components/LoginScreen";

interface AuthGateProps {
  children: (user: AppUser) => React.ReactNode;
  allowedUserIds?: readonly string[];
}

const GOOGLE_OAUTH_STATE_KEY = "norys.google-oauth-state";

function AuthLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-black">
      <div className="rounded-[22px] bg-[#1C1C1E] px-6 py-4 flex items-center gap-3 text-[#A1A1AA] text-[14px]">
        <Loader2
          className="w-4 h-4 animate-spin text-[#0A84FF]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>Connecting to Norys…</span>
      </div>
    </div>
  );
}

// The entry screens carry the landing fonts, so they load as their own chunk
// and never weigh down the chat for signed-in users.
const LoginScreen = dynamic(
  () => import("@/components/LoginScreen").then((m) => m.LoginScreen),
  { ssr: false, loading: () => <AuthLoading /> }
);
const PrivatePreviewScreen = dynamic(
  () => import("@/components/LoginScreen").then((m) => m.PrivatePreviewScreen),
  { ssr: false, loading: () => <AuthLoading /> }
);

export function AuthGate({ children, allowedUserIds }: AuthGateProps) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const configured = isAppwriteConfigured();

  const refreshUser = useCallback(async () => {
    try {
      const current = await fetchCurrentAppUser();
      setUser(current);
    } catch (err) {
      setError(formatAuthError(err, "NOR-104"));
      setUser(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const client = getAppwriteClient();
    if (!client) {
      setChecking(false);
      return;
    }

    void client.ping().catch(() => {});

    const unsub = onAuthChanged(() => {
      void refreshUser();
    });

    const initializeAuth = async () => {
      const url = new URL(window.location.href);
      const tokenId = url.searchParams.get("tokenId");
      const secret = url.searchParams.get("secret");

      if (tokenId || secret) {
        const returnedState = url.searchParams.get("state");
        const expectedState = window.sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
        window.sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
        url.searchParams.delete("tokenId");
        url.searchParams.delete("secret");
        url.searchParams.delete("state");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);

        if (!tokenId || !secret || !expectedState || returnedState !== expectedState) {
          setError(reportClientError("NOR-102", "Google sign-in could not be verified"));
          setChecking(false);
          return;
        }

        try {
          const account = getAppwriteAccount();
          if (!account) throw new Error("Appwrite is not configured.");
          await account.createSession({ tokenId, secret });
        } catch (err) {
          setError(formatAuthError(err, "NOR-102"));
          setUser(null);
          setChecking(false);
          return;
        }
      } else if (url.searchParams.get("auth_error") === "oauth") {
        const oauthDetail = url.searchParams.get("error");
        setError(reportClientError("NOR-102", oauthDetail ?? "OAuth callback failed"));
        url.searchParams.delete("auth_error");
        url.searchParams.delete("error");
        url.searchParams.delete("state");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        window.sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
      }

      await refreshUser();
    };

    void initializeAuth();
    return () => unsub();
  }, [refreshUser]);

  if (!configured) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-black">
        <div className="max-w-md w-full rounded-[22px] bg-[#1C1C1E] p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-[#FF453A]">
            <AlertCircle className="w-5 h-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h1 className="text-[17px] font-semibold text-white text-balance">
              Norys is unavailable
            </h1>
          </div>
          <p className="text-[14px] text-[#A1A1AA] leading-relaxed">
            <ErrorNoticeText message={reportClientError("NOR-101")} />
          </p>
        </div>
      </div>
    );
  }

  if (checking) {
    return <AuthLoading />;
  }

  if (user) {
    if (allowedUserIds && !allowedUserIds.includes(user.uid)) {
      const handleRestrictedSignOut = async () => {
        const account = getAppwriteAccount();
        if (!account) return;
        setBusy("signout");
        try {
          await account.deleteSession({ sessionId: "current" });
          setUser(null);
        } catch (err) {
          setError(formatAuthError(err, "NOR-104"));
        } finally {
          setBusy(null);
        }
      };

      return (
        <PrivatePreviewScreen
          account={user.email ?? user.displayName ?? "Guest"}
          busy={busy === "signout"}
          error={error}
          onSignOut={() => void handleRestrictedSignOut()}
        />
      );
    }
    return <>{children(user)}</>;
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const account = getAppwriteAccount();
    if (!account) return;
    setError(null);
    setBusy("email");
    try {
      const cleanEmail = email.trim();
      if (mode === "signin") {
        await account.createEmailPasswordSession({
          email: cleanEmail,
          password,
        });
      } else {
        await account.create({
          userId: ID.unique(),
          email: cleanEmail,
          password,
        });
        await account.createEmailPasswordSession({
          email: cleanEmail,
          password,
        });
      }
      await refreshUser();
    } catch (err) {
      setError(formatAuthError(err, "NOR-106"));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogle = async () => {
    const account = getAppwriteAccount();
    if (!account || typeof window === "undefined") return;
    setError(null);
    setBusy("google");
    try {
      const origin = window.location.origin;
      const state = window.crypto.randomUUID();
      window.sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
      account.createOAuth2Token({
        provider: OAuthProvider.Google,
        success: `${origin}/chat`,
        failure: `${origin}/chat?auth_error=oauth`,
        state,
      });
    } catch (err) {
      window.sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
      setError(formatAuthError(err, "NOR-102"));
      setBusy(null);
    }
  };

  return (
    <LoginScreen
      mode={mode}
      onModeChange={(next) => {
        setMode(next);
        setError(null);
      }}
      email={email}
      onEmailChange={setEmail}
      password={password}
      onPasswordChange={setPassword}
      busy={busy}
      error={error}
      onSubmit={handleEmailSubmit}
      onGoogle={() => void handleGoogle()}
    />
  );
}
