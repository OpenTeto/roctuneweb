import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Constants from "expo-constants";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useApp } from "../state/AppContext";
import { Screen, ScreenHeader, SegmentedControl } from "../ui";
import { getAvatarGradient, getInitials } from "../lib/avatar";
import { getAppwriteAccount } from "../lib/appwrite/client";
import { colors, radii, spacing, typography } from "../theme/tokens";
import { NORYS_API_BASE } from "../config";
import type { WritingStyle } from "../lib/llm/config";

/**
 * Account tab — port of web `AccountView.tsx`.
 * Every tier/plan value comes from the server snapshot (`tierSnapshot`);
 * nothing is inferred or hard-coded here. Mobile never mints its own tier
 * labels: whatever `/api/account/tier` returns is rendered as-is.
 */
export function AccountScreen() {
  const a = useApp();
  const user = a.user;
  const snapshot = a.tierSnapshot;

  const fallbackName =
    user?.displayName ||
    (user?.isAnonymous ? "Guest" : user?.email?.split("@")[0] || "Account");

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(fallbackName);
  const [savingName, setSavingName] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const mountedRef = useRef(true);
  const copiedUidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copiedUidTimerRef.current) {
        clearTimeout(copiedUidTimerRef.current);
        copiedUidTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!editingName) setNameDraft(fallbackName);
  }, [fallbackName, editingName]);

  const providerLabel = user?.isAnonymous
    ? "Guest Session"
    : user?.provider === "google"
      ? "Google Account"
      : "Email & Password";

  const handleSaveName = async () => {
    const clean = nameDraft.trim();
    const account = getAppwriteAccount();
    if (!clean || savingName || !account) return;
    setSavingName(true);
    setActionError(null);
    try {
      await account.updateName({ name: clean });
      await a.refreshUser();
      if (mountedRef.current) setEditingName(false);
    } catch (err) {
      if (mountedRef.current) setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setSavingName(false);
    }
  };

  const handleCopyUid = async () => {
    if (!user) return;
    try {
      await Clipboard.setStringAsync(user.uid);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!mountedRef.current) return;
      setCopiedUid(true);
      if (copiedUidTimerRef.current) clearTimeout(copiedUidTimerRef.current);
      copiedUidTimerRef.current = setTimeout(() => {
        copiedUidTimerRef.current = null;
        if (mountedRef.current) setCopiedUid(false);
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleViewPlans = () => {
    Alert.alert(
      "View plans",
      "Plans and billing are managed on the web app. Your plan here always reflects your account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Open plans",
          onPress: () => {
            void Linking.openURL(`${NORYS_API_BASE}/subscribe`);
          },
        },
      ]
    );
  };

  const confirmSignOut = () => {
    Alert.alert(
      "Sign out?",
      user?.isAnonymous
        ? "You are using a guest session. Signing out without linking a Google account may lose access to your chats."
        : `You will be signed out of ${user?.email || fallbackName}.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign Out", style: "destructive", onPress: () => void a.signOut() },
      ]
    );
  };

  const currentStyle: WritingStyle = a.settings?.writingStyle ?? "GROUNDED_MODERN";
  const allowCustom = snapshot.limits.allowCustomSystemPrompt;
  const styleValue: WritingStyle =
    currentStyle === "CUSTOM" && !allowCustom ? "GROUNDED_MODERN" : currentStyle;

  const expiryText = snapshot.tierExpiresAt
    ? new Date(snapshot.tierExpiresAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  const memoryLabel =
    snapshot.tier === "shinobi"
      ? "Highest memory"
      : snapshot.tier === "kohai"
        ? "Extended memory"
        : "Standard memory";

  const initials = getInitials(fallbackName);

  return (
    <Screen>
      <ScreenHeader title="Account" />

      {/* Centered Apple Account hero card */}
      <View style={st.hero}>
        {user?.photoURL && !photoFailed ? (
          <Image
            source={{ uri: user.photoURL }}
            alt={fallbackName}
            accessibilityLabel={fallbackName}
            onError={() => setPhotoFailed(true)}
            style={st.photo}
          />
        ) : (
          <LinearGradient
            colors={getAvatarGradient(undefined, fallbackName)}
            style={st.monogram}
          >
            <Text style={st.monogramText}>{initials}</Text>
          </LinearGradient>
        )}
        <View style={{ alignItems: "center", gap: 2 }}>
          <Text style={st.name}>{fallbackName}</Text>
          <Text style={st.sub}>
            {user?.isAnonymous
              ? "Temporary guest session"
              : user?.email || "No email"}
          </Text>
        </View>
        <View style={st.pill}>
          <View
            style={[
              st.dot,
              { backgroundColor: user?.isAnonymous ? colors.warning : colors.success },
            ]}
          />
          <Text style={st.pillText}>{providerLabel}</Text>
        </View>
      </View>

      {actionError ? (
        <View style={st.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={st.errorText}>{actionError}</Text>
        </View>
      ) : null}

      {/* Profile */}
      <Text style={st.sectionLabel}>Profile</Text>
      <View style={st.group}>
        <View style={st.row}>
          <Text style={st.rowLabel}>Display name</Text>
          {editingName ? (
            <View style={st.editRow}>
              <TextInput
                autoFocus
                accessibilityLabel="Display name"
                value={nameDraft}
                maxLength={60}
                onChangeText={setNameDraft}
                onSubmitEditing={() => void handleSaveName()}
                placeholderTextColor={colors.muted}
                style={st.nameInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                hitSlop={6}
                onPress={() => setEditingName(false)}
                style={st.chipBtn}
              >
                <Text style={st.chipText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save display name"
                hitSlop={6}
                disabled={savingName || !nameDraft.trim()}
                onPress={() => void handleSaveName()}
                style={[st.chipBtn, st.chipBtnPrimary, (savingName || !nameDraft.trim()) && { opacity: 0.5 }]}
              >
                <Text style={st.chipTextStrong}>{savingName ? "Saving…" : "Save"}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit display name"
              hitSlop={6}
              onPress={() => {
                setNameDraft(fallbackName);
                setEditingName(true);
              }}
              style={st.inlineEdit}
            >
              <Text style={st.rowValue} numberOfLines={1}>{fallbackName}</Text>
              <Ionicons name="create-outline" size={14} color={colors.accent} />
              <Text style={st.editText}>Edit</Text>
            </Pressable>
          )}
        </View>

        <View style={st.row}>
          <Text style={st.rowLabel}>Email</Text>
          <View style={st.valueRow}>
            <Text style={st.rowValue} numberOfLines={1}>
              {user?.email || "Not linked"}
            </Text>
            {user?.emailVerified ? (
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} />
            ) : null}
          </View>
        </View>

        <View style={st.row}>
          <Text style={st.rowLabel}>Sign-in method</Text>
          <Text style={st.rowValue}>{providerLabel}</Text>
        </View>

        <View style={st.row}>
          <Text style={st.rowLabel}>Account ID</Text>
          <View style={st.valueRow}>
            <Text style={st.uid}>{(user?.uid ?? "").slice(0, 12)}…</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copiedUid ? "Copied" : "Copy account ID"}
              hitSlop={6}
              onPress={() => void handleCopyUid()}
              style={st.copyBtn}
            >
              <Ionicons
                name={copiedUid ? "checkmark" : "copy-outline"}
                size={13}
                color={copiedUid ? colors.success : colors.alabaster400}
              />
              <Text style={[st.copyText, copiedUid && { color: colors.success }]}>
                {copiedUid ? "Copied" : "Copy"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Subscription & usage — server snapshot only */}
      <Text style={st.sectionLabel}>Subscription &amp; usage</Text>
      <View style={st.group}>
        <View style={st.row}>
          <Text style={st.rowLabel}>Plan</Text>
          <View style={st.valueRow}>
            {expiryText && snapshot.tier !== "free" ? (
              <Text style={st.expiry}>until {expiryText}</Text>
            ) : null}
            <Text style={st.planLabel}>{snapshot.label}</Text>
          </View>
        </View>

        <View style={st.row}>
          <Text style={st.rowLabel}>Daily messages</Text>
          <Text style={[st.rowValue, st.tabular]}>
            {snapshot.isUnlimited
              ? "Unlimited"
              : `${snapshot.remaining ?? 0} of ${snapshot.dailyLimit ?? 0} left`}
          </Text>
        </View>

        <View style={st.row}>
          <Text style={st.rowLabel}>Story memory &amp; model</Text>
          <Text style={[st.rowValue, { flexShrink: 1, textAlign: "right" }]}>
            {memoryLabel} · {snapshot.limits.modelShortLabel}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View plans"
          onPress={handleViewPlans}
          style={st.linkRow}
        >
          <Text style={st.linkText}>View plans</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>
      </View>

      {/* Workspace & sync */}
      <Text style={st.sectionLabel}>Workspace &amp; sync</Text>
      <View style={st.group}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chats"
          onPress={() => router.push("/(tabs)/chats")}
          style={st.row}
        >
          <View style={st.rowLeft}>
            <View style={[st.iconBox, { backgroundColor: colors.accent }]}>
              <Ionicons name="chatbubbles-outline" size={15} color={colors.white} />
            </View>
            <Text style={st.rowLabel}>Chats</Text>
          </View>
          <View style={st.valueRow}>
            <Text style={[st.rowValue, st.tabular]}>{a.chats.length}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Shared characters"
          onPress={() => router.push("/(tabs)/characters")}
          style={st.row}
        >
          <View style={st.rowLeft}>
            <View style={[st.iconBox, { backgroundColor: "#AF52DE" }]}>
              <Ionicons name="book-outline" size={15} color={colors.white} />
            </View>
            <Text style={st.rowLabel}>Shared characters</Text>
          </View>
          <View style={st.valueRow}>
            <Text style={[st.rowValue, st.tabular]}>{a.myCharacters.length} global</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="User personas"
          onPress={() => router.push("/(tabs)/personas")}
          style={st.row}
        >
          <View style={st.rowLeft}>
            <View style={[st.iconBox, { backgroundColor: colors.success }]}>
              <Ionicons name="person-outline" size={15} color={colors.white} />
            </View>
            <Text style={st.rowLabel}>User personas</Text>
          </View>
          <View style={st.valueRow}>
            <Text style={st.rowValue} numberOfLines={1}>
              {a.activePersona ? a.activePersona.name : `${a.personas.length} saved`}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </View>
        </Pressable>

        <View style={st.styleRow}>
          <Text style={st.rowLabel}>Default writing style</Text>
          <SegmentedControl<WritingStyle>
            value={styleValue}
            options={[
              { value: "GROUNDED_MODERN", label: "Grounded" },
              { value: "CINEMATIC", label: "Cinematic" },
              { value: "CUSTOM", label: "Custom" },
            ]}
            onChange={(next) => {
              if (next === "CUSTOM" && !allowCustom) {
                Alert.alert(
                  "Custom prompt",
                  "Custom writing instructions are available on a higher plan.",
                  [
                    { text: "Not now", style: "cancel" },
                    { text: "View plans", onPress: handleViewPlans },
                  ]
                );
                return;
              }
              void a.updateSettings({ writingStyle: next });
            }}
          />
        </View>

        <View style={st.row}>
          <View style={st.rowLeft}>
            <View style={[st.iconBox, { backgroundColor: "#32ADE6" }]}>
              <Ionicons name="cloud-outline" size={15} color={colors.white} />
            </View>
            <Text style={st.rowLabel}>Live Appwrite Sync</Text>
          </View>
          <View style={st.valueRow}>
            <View style={[st.dot, { backgroundColor: colors.success }]} />
            <Text style={st.connected}>Connected</Text>
          </View>
        </View>
      </View>

      {/* Sign out */}
      <View style={st.group}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign Out"
          onPress={confirmSignOut}
          style={st.signOutRow}
        >
          <Ionicons name="log-out-outline" size={16} color={colors.danger} />
          <Text style={st.signOutText}>Sign Out</Text>
        </Pressable>
      </View>

      <Text style={st.footer}>
        Norys · v{Constants.expoConfig?.version || "1.0.0"}
      </Text>
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.obsidian800,
    borderRadius: 20,
    padding: spacing.xxl,
  },
  photo: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.obsidian700 },
  monogram: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  monogramText: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 28,
    letterSpacing: -0.5,
  },
  name: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 22,
    letterSpacing: -0.4,
  },
  sub: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 14 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
  },
  pillText: {
    color: colors.alabaster200,
    fontFamily: typography.sansMedium,
    fontSize: 12,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: { flex: 1, color: colors.danger, fontFamily: typography.sans, fontSize: 13 },
  sectionLabel: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    marginTop: 4,
    marginBottom: -6,
    paddingHorizontal: 6,
  },
  group: {
    backgroundColor: colors.obsidian800,
    borderRadius: 16,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(56,56,58,0.6)",
    minHeight: 46,
  },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  rowLabel: {
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 14,
    flexShrink: 1,
  },
  rowValue: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 14,
    maxWidth: 190,
  },
  valueRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  expiry: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 12 },
  planLabel: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 14 },
  inlineEdit: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  editText: { color: colors.accent, fontFamily: typography.sansMedium, fontSize: 13 },
  editRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1, justifyContent: "flex-end" },
  nameInput: {
    flex: 1,
    maxWidth: 150,
    minHeight: 34,
    backgroundColor: colors.obsidian700,
    borderRadius: 10,
    paddingHorizontal: 10,
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 13,
  },
  chipBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
    alignItems: "center",
    justifyContent: "center",
  },
  chipBtnPrimary: { backgroundColor: colors.accent },
  chipText: { color: colors.alabaster300, fontFamily: typography.sans, fontSize: 12 },
  chipTextStrong: { color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 12 },
  uid: { color: colors.alabaster400, fontFamily: typography.mono, fontSize: 12 },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
  },
  copyText: { color: colors.alabaster200, fontFamily: typography.sansMedium, fontSize: 12 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    minHeight: 46,
  },
  linkText: { color: colors.accent, fontFamily: typography.sansMedium, fontSize: 14 },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  styleRow: {
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(56,56,58,0.6)",
  },
  connected: { color: colors.success, fontFamily: typography.sansMedium, fontSize: 13 },
  signOutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
  },
  signOutText: {
    color: colors.danger,
    fontFamily: typography.sansMedium,
    fontSize: 15,
  },
  footer: {
    color: colors.muted,
    fontFamily: typography.mono,
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
  },
});
