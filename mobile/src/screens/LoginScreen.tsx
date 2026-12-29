/**
 * Auth entry — port of web `LoginScreen` (`AuthShell` + `nl-*` styles):
 * serif wordmark, serif headline with italic accent, iOS grouped fields,
 * white primary action, signup private-preview note and footer links.
 * Wiring (mode switch, email/password, guest session, Google placeholder)
 * is unchanged from Phase 2.
 */

import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useApp } from "../state/AppContext";
import { formatAuthError, reportClientError } from "../lib/errors";
import {
  GOOGLE_SIGN_IN_WEB_ONLY_NOTE,
  isGoogleSignInAvailable,
} from "../lib/appwrite/client";
import { NORYS_API_BASE } from "../config";
import { colors, radii, spacing, typography } from "../theme/tokens";

export default function LoginScreen() {
  const { signInEmail, signUpEmail, signInGuest, authError } = useApp();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"email" | "guest" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSignin = mode === "signin";
  const canSubmit = busy === null && email.trim().length > 0 && password.length > 0;

  const handleSubmit = async () => {
    setError(null);
    setBusy("email");
    try {
      if (isSignin) {
        await signInEmail(email, password);
      } else {
        await signUpEmail(email, password);
      }
    } catch (err) {
      setError(formatAuthError(err, "NOR-106"));
    } finally {
      setBusy(null);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setBusy("guest");
    try {
      await signInGuest();
    } catch (err) {
      setError(reportClientError("NOR-105", err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.wordmark} accessibilityRole="header">Norys</Text>
          <Text style={styles.sceneTitle}>
            A quiet place for stories <Text style={styles.sceneTitleEm}>that stick.</Text>
          </Text>
          <Text style={styles.sceneSub}>
            Characters with a real memory. Stories that never reset.
          </Text>

          <Text style={styles.title}>{isSignin ? "Sign in" : "Create account"}</Text>
          <Text style={styles.lede}>
            {isSignin
              ? "Pick up where your story left off"
              : "Keep your characters and chats in one place"}
          </Text>

          <View style={styles.segment} accessibilityRole="tablist">
            {(["signin", "signup"] as const).map((m) => {
              const active = mode === m;
              return (
                <Pressable
                  testID={`login-mode-${m}`}
                  key={m}
                  onPress={() => {
                    setMode(m);
                    setError(null);
                  }}
                  style={[styles.segmentItem, active && styles.segmentItemActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {m === "signin" ? "Sign in" : "Create account"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!isSignin && (
            <View style={styles.note}>
              <Ionicons name="information-circle-outline" size={16} color={colors.alabaster400} />
              <Text style={styles.noteText}>
                Norys is in private preview. New accounts can’t open chat yet.
              </Text>
            </View>
          )}

          {(error || authError) && (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={colors.dangerBright} />
              <Text style={styles.errorText}>{error ?? authError}</Text>
              {error && (
                <Pressable
                  testID="login-retry"
                  accessibilityRole="button"
                  accessibilityLabel="Try signing in again"
                  onPress={() => void handleSubmit()}
                  style={styles.retry}
                >
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              )}
            </View>
          )}

          <Pressable
            accessibilityLabel="Continue with Google"
            accessibilityHint={
              isGoogleSignInAvailable() ? undefined : GOOGLE_SIGN_IN_WEB_ONLY_NOTE
            }
            disabled
            style={[styles.button, styles.buttonSecondary, styles.buttonDisabled]}
          >
            <Ionicons name="logo-google" size={18} color={colors.alabaster400} />
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>
              Continue with Google
            </Text>
          </Pressable>
          {!isGoogleSignInAvailable() && (
            <Text style={styles.hint}>{GOOGLE_SIGN_IN_WEB_ONLY_NOTE}</Text>
          )}

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>or</Text>
            <View style={styles.orLine} />
          </View>

          <View style={styles.group}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Email</Text>
              <TextInput
                testID="login-email"
                accessibilityLabel="Email address"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                style={styles.input}
                editable={busy === null}
              />
            </View>
            <View style={[styles.row, styles.rowDivider]}>
              <Text style={styles.rowLabel}>Password</Text>
              <TextInput
                testID="login-password"
                accessibilityLabel="Password"
                value={password}
                onChangeText={setPassword}
                placeholder={isSignin ? "Required" : "8 characters or more"}
                placeholderTextColor={colors.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType={isSignin ? "password" : "newPassword"}
                autoComplete={isSignin ? "current-password" : "new-password"}
                style={styles.input}
                editable={busy === null}
              />
              <Pressable
                testID="login-password-visibility"
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eye}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityState={{ selected: showPassword }}
              >
                <Ionicons
                  name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={18}
                  color={colors.alabaster400}
                />
              </Pressable>
            </View>
          </View>

          <Pressable
            testID="login-submit"
            onPress={() => void handleSubmit()}
            disabled={!canSubmit}
            style={[
              styles.button,
              styles.buttonPrimary,
              !canSubmit && styles.buttonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit, busy: busy === "email" }}
          >
            {busy === "email" && (
              <ActivityIndicator size="small" color={colors.tabBar} />
            )}
            <Text style={styles.buttonText}>
              {busy === "email"
                ? isSignin
                  ? "Signing in…"
                  : "Creating account…"
                : isSignin
                  ? "Sign in"
                  : "Create account"}
            </Text>
          </Pressable>

          <Pressable
            testID="login-guest"
            onPress={() => void handleGuest()}
            disabled={busy !== null}
            style={[styles.button, styles.buttonGhost, busy !== null && styles.buttonDisabled]}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy !== null, busy: busy === "guest" }}
          >
            {busy === "guest" && (
              <ActivityIndicator size="small" color={colors.alabaster200} />
            )}
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>
              Continue as guest
            </Text>
          </Pressable>
          <Text style={styles.hint}>
            Guest sessions are temporary and tied to this device.
          </Text>

          <View style={styles.footer}>
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(NORYS_API_BASE)}
              style={styles.footerLinkButton}
            >
              <Text style={styles.footerLink}>Home</Text>
            </Pressable>
            <Text style={styles.footerDot}>·</Text>
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`${NORYS_API_BASE}/privacy`)}
              style={styles.footerLinkButton}
            >
              <Text style={styles.footerLink}>Privacy policy</Text>
            </Pressable>
          </View>
          <Text style={styles.terms}>
            By continuing you agree to Norys’s terms of use and privacy policy.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.black },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl,
  },
  wordmark: {
    color: colors.frost,
    fontFamily: typography.serif,
    fontSize: 26,
    letterSpacing: -0.78,
    marginBottom: spacing.xxl,
  },
  sceneTitle: {
    color: colors.frost,
    fontFamily: typography.serif,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -1,
    maxWidth: 320,
  },
  sceneTitleEm: {
    fontFamily: typography.serifItalic,
    color: colors.accentSoft,
  },
  sceneSub: {
    color: colors.alabaster300,
    fontFamily: typography.sans,
    fontSize: 14,
    lineHeight: 21,
    marginTop: spacing.sm,
    marginBottom: spacing.xxxl,
    maxWidth: 320,
  },
  title: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 18,
    marginBottom: spacing.xs,
  },
  lede: {
    color: colors.alabaster300,
    fontFamily: typography.sans,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.xl,
  },
  segment: {
    flexDirection: "row",
    backgroundColor: colors.obsidian850,
    borderRadius: radii.pill,
    padding: 3,
    height: 44,
    marginBottom: spacing.xl,
  },
  segmentItem: {
    flex: 1,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentItemActive: { backgroundColor: colors.obsidian700 },
  segmentText: {
    color: colors.alabaster400,
    fontFamily: typography.sansMedium,
    fontSize: 13,
  },
  segmentTextActive: { color: colors.white },
  note: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  noteText: {
    flex: 1,
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  errorText: {
    flex: 1,
    color: colors.dangerBright,
    fontFamily: typography.sans,
    fontSize: 13,
    lineHeight: 20,
  },
  retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm },
  retryText: {
    color: colors.dangerBright,
    fontFamily: typography.sansSemiBold,
    fontSize: 13,
    textDecorationLine: "underline",
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 52,
    borderRadius: 26,
    paddingHorizontal: spacing.lg,
  },
  buttonPrimary: { backgroundColor: colors.frost, marginTop: spacing.lg },
  buttonSecondary: {
    backgroundColor: colors.obsidian800,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
  },
  buttonGhost: { backgroundColor: "transparent" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: {
    color: colors.tabBar,
    fontFamily: typography.sansMedium,
    fontSize: 16,
  },
  buttonTextSecondary: { color: colors.frost },
  hint: {
    color: colors.muted,
    fontFamily: typography.sans,
    fontSize: 11,
    lineHeight: 15,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    textAlign: "center",
  },
  orRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginVertical: spacing.xl,
  },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.hairlineStrong },
  orText: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
  },
  group: {
    backgroundColor: colors.obsidian800,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairlineStrong,
  },
  rowLabel: {
    width: 80,
    color: colors.alabaster300,
    fontFamily: typography.sans,
    fontSize: 15,
  },
  input: {
    flex: 1,
    minHeight: 52,
    color: colors.frost,
    fontFamily: typography.sans,
    fontSize: 15,
    paddingVertical: 0,
  },
  eye: {
    width: 40,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    marginTop: spacing.xxl,
  },
  footerLinkButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm },
  footerLink: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    textDecorationLine: "underline",
  },
  footerDot: { color: colors.muted, fontSize: 13 },
  terms: {
    color: colors.muted,
    fontFamily: typography.sans,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: spacing.xs,
  },
});
