"use client";

import React, { useState } from "react";
import { OAuthProvider } from "appwrite";
import {
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  Copy,
  Edit3,
  Loader2,
  LogOut,
  MessageSquare,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import {
  AppUser,
  getAppwriteAccount,
  notifyAuthChanged,
} from "@/lib/appwrite/client";
import { UserPersona, UserSettings } from "@/lib/appwrite/schema";
import { reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import { WritingStyle } from "@/lib/llm/config";
import { IosSegmentedControl } from "@/components/IosSegmentedControl";
import { getAppleMonogramGradient } from "@/components/AvatarBadge";
import {
  DEFAULT_FREE_SNAPSHOT,
  UserTierSnapshot,
} from "@/lib/tiers/config";

interface AccountViewProps {
  user: AppUser;
  settings: UserSettings | null;
  activePersona: UserPersona | null;
  chatsCount: number;
  charactersCount: number;
  personasCount: number;
  onUpdateGlobalSettings: (
    patch: Partial<Pick<UserSettings, "writingStyle">>
  ) => Promise<void>;
  onNavigateTab: (tab: "chats" | "studio" | "personas") => void;
  tierSnapshot: UserTierSnapshot | null;
  tierLoading: boolean;
  onOpenUpgradeModal: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AccountView({
  user,
  settings,
  activePersona,
  chatsCount,
  charactersCount,
  personasCount,
  onUpdateGlobalSettings,
  onNavigateTab,
  tierSnapshot,
  tierLoading,
  onOpenUpgradeModal,
}: AccountViewProps) {
  const [displayName, setDisplayName] = useState(
    user.displayName || (user.isAnonymous ? "Guest" : user.email?.split("@")[0] || "Account")
  );
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [savingName, setSavingName] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const [copiedUid, setCopiedUid] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const providerLabel = user.isAnonymous
    ? "Guest Session"
    : user.provider === "google"
    ? "Google Account"
    : "Email & Password";

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    const account = getAppwriteAccount();
    if (!clean || savingName || !account) return;
    setSavingName(true);
    setActionError(null);
    try {
      await account.updateName({ name: clean });
      setDisplayName(clean);
      setEditingName(false);
      notifyAuthChanged();
    } catch (err) {
      setActionError(reportClientError("NOR-107", err));
    } finally {
      setSavingName(false);
    }
  };

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleLinkGoogle = async () => {
    const account = getAppwriteAccount();
    if (linkingGoogle || !account || typeof window === "undefined") return;
    setLinkingGoogle(true);
    setActionError(null);
    try {
      const origin = window.location.origin;
      account.createOAuth2Session({
        provider: OAuthProvider.Google,
        success: `${origin}/chat`,
        failure: `${origin}/chat?auth_error=oauth`,
      });
    } catch (err) {
      setActionError(reportClientError("NOR-107", err));
      setLinkingGoogle(false);
    }
  };

  const handleConfirmSignOut = async () => {
    const account = getAppwriteAccount();
    if (!account || signingOut) return;
    setSigningOut(true);
    try {
      await account.deleteSession({ sessionId: "current" });
      notifyAuthChanged();
    } finally {
      setSigningOut(false);
      setConfirmSignOut(false);
    }
  };

  const currentStyle: WritingStyle = settings?.writingStyle ?? "GROUNDED_MODERN";
  const resolvedTier = tierSnapshot ?? DEFAULT_FREE_SNAPSHOT;
  const expiryText = resolvedTier.tierExpiresAt
    ? new Date(resolvedTier.tierExpiresAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <div className="flex-1 overflow-y-auto bg-black">
      <div className="px-6 lg:px-8 py-8 max-w-3xl mx-auto w-full space-y-6">
        <h2 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] text-white">
          Account
        </h2>

        {/* Centered Apple Account Hero Card */}
        <div className="ios-list-item rounded-[20px] bg-[#1C1C1E] p-6 flex flex-col items-center text-center space-y-3">
          {user.photoURL && !photoFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setPhotoFailed(true)}
              className="w-20 h-20 rounded-full object-cover bg-[#2C2C2E] ring-1 ring-white/10"
            />
          ) : (
            <div
              style={{
                background: getAppleMonogramGradient(undefined, displayName),
              }}
              className="w-20 h-20 rounded-full text-white text-[28px] font-semibold tracking-[-0.02em] flex items-center justify-center select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
            >
              {getInitials(displayName)}
            </div>
          )}

          <div className="space-y-0.5">
            <div className="text-[22px] font-bold tracking-[-0.02em] text-white">
              {displayName}
            </div>
            <div className="text-[14px] text-[#8E8E93]">
              {user.isAnonymous ? "Temporary guest session" : user.email || "No email"}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#2C2C2E] text-[12px] font-medium text-[#EBEBF5]">
            <span
              className={`w-2 h-2 rounded-full ${
                user.isAnonymous ? "bg-[#FF9F0A]" : "bg-[#30D158]"
              }`}
              aria-hidden="true"
            />
            <span>{providerLabel}</span>
          </div>

          {user.isAnonymous && (
            <button
              type="button"
              disabled={linkingGoogle}
              onClick={() => void handleLinkGoogle()}
              className="ios-press h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              {linkingGoogle && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
              )}
              <span>Link Google Account</span>
            </button>
          )}
        </div>

        {actionError && (
          <div className="ios-toast-in rounded-[14px] bg-[#FF453A]/15 px-4 py-3 text-[13px] text-[#FF453A]">
            <ErrorNoticeText message={actionError} />
          </div>
        )}

        {/* Profile Section */}
        <section className="space-y-2">
          <h3 className="px-4 text-[13px] font-normal text-[#8E8E93]">
            Profile
          </h3>
          <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
            {/* Display Name */}
            <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[14px] text-white">Display name</span>
              {editingName ? (
                <form
                  onSubmit={(e) => void handleSaveName(e)}
                  className="flex items-center gap-2 flex-1 max-w-xs justify-end"
                >
                  <input
                    autoFocus
                    type="text"
                    maxLength={60}
                    aria-label="Display name"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setEditingName(false);
                    }}
                    className="flex-1 min-w-0 h-8 rounded-[10px] bg-[#2C2C2E] px-3 text-[13px] text-white focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="h-8 px-2.5 rounded-full bg-[#2C2C2E] text-[12px] text-[#A1A1AA] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingName || !nameDraft.trim()}
                    className="ios-press h-8 px-3 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-[12px] font-semibold text-white disabled:opacity-50"
                  >
                    {savingName ? "Saving…" : "Save"}
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2.5">
                  <span className="text-[14px] text-[#8E8E93]">{displayName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(displayName);
                      setEditingName(true);
                    }}
                    className="ios-press text-[13px] font-medium text-[#0A84FF] hover:text-[#409CFF] inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>
              )}
            </div>

            {/* Email */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Email</span>
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[14px] text-[#8E8E93] truncate">
                  {user.email || "Not linked"}
                </span>
                {user.emailVerified && (
                  <ShieldCheck
                    className="w-4 h-4 text-[#30D158] shrink-0"
                    strokeWidth={1.75}
                    aria-label="Verified email"
                  />
                )}
              </div>
            </div>

            {/* Sign-in Method */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Sign-in method</span>
              <span className="text-[14px] text-[#8E8E93]">{providerLabel}</span>
            </div>

            {/* Account ID */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Account ID</span>
              <div className="flex items-center gap-2">
                <code className="font-mono text-[12px] text-[#8E8E93]">
                  {user.uid.slice(0, 12)}…
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyUid()}
                  className="ios-press h-7 px-2.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-[#EBEBF5] inline-flex items-center gap-1"
                >
                  {copiedUid ? (
                    <>
                      <Check
                        className="ios-scale-in w-3.5 h-3.5 text-[#30D158]"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                      <span className="text-[#30D158]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-[#8E8E93]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Subscription & Usage Section */}
        <section className="space-y-2">
          <h3 className="px-4 text-[13px] font-normal text-[#8E8E93]">
            Subscription &amp; usage
          </h3>
          <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Plan</span>
              {tierLoading && !tierSnapshot ? (
                <span className="h-5 w-16 rounded-full bg-[#2C2C2E] animate-pulse" />
              ) : (
                <div className="flex items-center gap-2">
                  {expiryText && resolvedTier.tier !== "free" && (
                    <span className="text-[12px] text-[#8E8E93]">
                      until {expiryText}
                    </span>
                  )}
                  <span className="text-[14px] font-medium text-white">
                    {resolvedTier.label}
                  </span>
                </div>
              )}
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Daily messages</span>
              <span className="text-[14px] tabular-nums text-[#8E8E93]">
                {tierLoading && !tierSnapshot
                  ? "…"
                  : resolvedTier.isUnlimited
                  ? "Unlimited"
                  : `${resolvedTier.remaining} of ${resolvedTier.dailyLimit} left`}
              </span>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] text-white">Story memory &amp; model</span>
              <span className="text-[14px] text-[#8E8E93]">
                {resolvedTier.tier === "shinobi"
                  ? "Highest memory"
                  : resolvedTier.tier === "kohai"
                  ? "Extended memory"
                  : "Standard memory"}{" "}
                · {resolvedTier.limits.modelShortLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenUpgradeModal}
              className="ios-row-press w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#2C2C2E]/60 text-left"
            >
              <span className="text-[14px] font-medium text-[#0A84FF]">
                View plans
              </span>
              <ChevronRight
                className="w-4 h-4 text-[#636366]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        {/* Workspace & Sync Section */}
        <section className="space-y-2">
          <h3 className="px-4 text-[13px] font-normal text-[#8E8E93]">
            Workspace &amp; sync
          </h3>
          <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigateTab("chats")}
              className="ios-row-press w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#2C2C2E]/60 text-left"
            >
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-[8px] bg-[#0A84FF] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4 text-white" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[14px] text-white">Chats</span>
              </div>
              <div className="flex items-center gap-1.5 text-[14px] text-[#8E8E93]">
                <span className="tabular-nums">{chatsCount}</span>
                <ChevronRight className="w-4 h-4 text-[#636366]" strokeWidth={1.75} aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("studio")}
              className="ios-row-press w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#2C2C2E]/60 text-left"
            >
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-[8px] bg-[#AF52DE] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4 text-white" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[14px] text-white">Shared characters</span>
              </div>
              <div className="flex items-center gap-1.5 text-[14px] text-[#8E8E93]">
                <span className="tabular-nums">{charactersCount} global</span>
                <ChevronRight className="w-4 h-4 text-[#636366]" strokeWidth={1.75} aria-hidden="true" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("personas")}
              className="ios-row-press w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#2C2C2E]/60 text-left"
            >
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-[8px] bg-[#30D158] flex items-center justify-center shrink-0">
                  <UserIcon className="w-4 h-4 text-white" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[14px] text-white">User personas</span>
              </div>
              <div className="flex items-center gap-1.5 text-[14px] text-[#8E8E93]">
                <span className="truncate max-w-[140px]">
                  {activePersona ? activePersona.name : `${personasCount} saved`}
                </span>
                <ChevronRight className="w-4 h-4 text-[#636366]" strokeWidth={1.75} aria-hidden="true" />
              </div>
            </button>

            {/* Default Writing Style */}
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[14px] text-white">Default writing style</span>
              <IosSegmentedControl
                ariaLabel="Default writing style"
                size="sm"
                value={
                  currentStyle === "CUSTOM" &&
                  !resolvedTier.limits.allowCustomSystemPrompt
                    ? "GROUNDED_MODERN"
                    : currentStyle
                }
                onChange={(s) => {
                  if (
                    s === "CUSTOM" &&
                    !resolvedTier.limits.allowCustomSystemPrompt
                  ) {
                    onOpenUpgradeModal();
                    return;
                  }
                  void onUpdateGlobalSettings({ writingStyle: s });
                }}
                options={[
                  { value: "GROUNDED_MODERN", label: "Grounded" },
                  { value: "CINEMATIC", label: "Cinematic" },
                  { value: "CUSTOM", label: "Custom" },
                ]}
                className="w-full sm:w-[250px]"
              />
            </div>

            {/* Cloud Sync */}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-[8px] bg-[#32ADE6] flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4 text-white" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-[14px] text-white">Live Appwrite Sync</span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#30D158]">
                <span className="w-2 h-2 rounded-full bg-[#30D158]" aria-hidden="true" />
                <span>Connected</span>
              </span>
            </div>
          </div>
        </section>

        {/* Sign Out Section */}
        <section className="rounded-[16px] bg-[#1C1C1E] overflow-hidden">
          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className="ios-press w-full h-12 text-[15px] font-medium text-[#FF453A] hover:bg-[#FF453A]/10 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </section>
      </div>

      {/* iOS Sign Out Confirmation Alert */}
      {confirmSignOut && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="signout-title"
          aria-describedby="signout-desc"
          className="ios-backdrop-in fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!signingOut) setConfirmSignOut(false);
          }}
        >
          <div
            className="ios-alert-in w-full max-w-[320px] rounded-[20px] bg-[#1C1C1E] border border-white/[0.08] overflow-hidden shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4 space-y-1.5">
              <h3 id="signout-title" className="text-[17px] font-semibold text-white">
                Sign out?
              </h3>
              <p id="signout-desc" className="text-[13px] text-[#A1A1AA] leading-snug">
                {user.isAnonymous
                  ? "You are using a guest session. Signing out without linking a Google account may lose access to your chats."
                  : `You will be signed out of ${user.email || displayName}.`}
              </p>
            </div>
            <div className="grid grid-cols-2 border-t border-[#38383A]/70 divide-x divide-[#38383A]/70">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => setConfirmSignOut(false)}
                className="h-11 text-[15px] font-normal text-[#0A84FF] hover:bg-white/[0.05] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleConfirmSignOut()}
                className="h-11 text-[15px] font-semibold text-[#FF453A] hover:bg-[#FF453A]/10 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {signingOut && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                )}
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
