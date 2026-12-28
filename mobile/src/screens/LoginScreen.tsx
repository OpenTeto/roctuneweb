/**
 * Minimal functional auth screen for Phase 2 (port of web `LoginScreen` +
 * `AuthGate` behaviour). The design-system agent will restyle this; the wiring
 * (mode switch, email/password, guest session, Google placeholder note) is
 * what matters here.
 */

import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
      setError(formatAuthError(err, isSignin ? "NOR-106" : "NOR-106"));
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
          <Text style={styles.wordmark}>Norys</Text>
          <Text style={styles.tagline}>
            A quiet place for stories <Text style={styles.taglineEm}>that stick.</Text>
          </Text>

          <Text style={styles.title}>{isSignin ? "Sign in" : "Create account"}</Text>
          <Text style={styles.lede}>
            {isSignin
              ? "Pick up where your story left off"
              : "Keep your characters and chats in one place"}
          </Text>

          <View style={styles.segment}>
            {(["signin", "signup"] as const).map((m) => (
              <Pressable
                testID={`login-mode-${m}`}
                key={m}
                onPress={() => {
                  setMode(m);
                  setError(null);
                }}
                style={[styles.segmentItem, mode === m && styles.segmentItemActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === m }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    mode === m && styles.segmentTextActive,
                  ]}
                >
                  {m === "signin" ? "Sign in" : "Create account"}
                </Text>
              </Pressable>
            ))}
          </View>

          {(error || authError) && (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{error ?? authError}</Text>
              {error && <Pressable testID="login-retry" accessibilityRole="button" accessibilityLabel="Try signing in again" onPress={() => void handleSubmit()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Text style={[styles.errorText, { textDecorationLine: "underline" }]}>Try again</Text></Pressable>}
            </View>
          )}

          <Pressable
            accessibilityLabel="Continue with Google"
            accessibilityHint={isGoogleSignInAvailable() ? undefined : GOOGLE_SIGN_IN_WEB_ONLY_NOTE}
            disabled
            style={[styles.button, styles.buttonSecondary, styles.buttonDisabled]}
          >
            <Ionicons name="logo-google" size={18} color={colors.alabaster400} />
            <Text style={[styles.buttonText, { color: colors.alabaster400 }]}>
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

          <View style={styles.passwordRow}>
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
              style={[styles.input, styles.passwordInput]}
              editable={busy === null}
            />
            <Pressable
              testID="login-password-visibility"
              onPress={() => setShowPassword((v) => !v)}
              style={styles.eye}
              accessibilityLabel={showPassword ? "Hide password" : "Show password"}
            >
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={18}
                color={colors.alabaster400}
              />
            </Pressable>
          </View>

          <Pressable
            testID="login-submit"
            onPress={() => void handleSubmit()}
            disabled={busy !== null || !email.trim() || !password}
            style={[
              styles.button,
              styles.buttonPrimary,
              (busy !== null || !email.trim() || !password) && styles.buttonDisabled,
            ]}
            accessibilityRole="button"
          >
            {busy === "email" && (
              <ActivityIndicator size="small" color={colors.white} />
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
            style={[styles.button, styles.buttonGhost]}
            accessibilityRole="button"
          >
            {busy === "guest" && (
              <ActivityIndicator size="small" color={colors.alabaster200} />
            )}
            <Text style={[styles.buttonText, { color: colors.alabaster200 }]}>
              Continue as guest
            </Text>
          </Pressable>
          <Text style={styles.hint}>
            Guest sessions are temporary and tied to this device.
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
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 28,
    letterSpacing: -0.8,
    marginBottom: spacing.lg,
  },
  tagline: {
    color: colors.alabaster200,
    fontFamily: typography.serif,
    fontSize: 22,
    lineHeight: 30,
    marginBottom: spacing.xxl,
  },
  taglineEm: {
    fontFamily: typography.serifItalic,
    color: colors.accentTint,
  },
  title: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 18,
    marginBottom: spacing.xs,
  },
  lede: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    marginBottom: spacing.xl,
  },
  segment: {
    flexDirection: "row",
    backgroundColor: colors.obsidian800,
    borderRadius: radii.card,
    padding: 3,
    marginBottom: spacing.lg,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radii.row,
    alignItems: "center",
  },
  segmentItemActive: {
    backgroundColor: colors.obsidian600,
  },
  segmentText: {
    color: colors.alabaster400,
    fontFamily: typography.sansMedium,
    fontSize: 12,
  },
  segmentTextActive: {
    color: colors.white,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.card,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontFamily: typography.sans,
    fontSize: 12,
    lineHeight: 17,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 46,
    borderRadius: radii.card,
    paddingHorizontal: spacing.lg,
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonSecondary: { backgroundColor: colors.obsidian800 },
  buttonGhost: { backgroundColor: "transparent" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 14,
  },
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
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.hairlineStrong },
  orText: {
    color: colors.muted,
    fontFamily: typography.sans,
    fontSize: 11,
  },
  input: {
    backgroundColor: colors.inputFill,
    borderRadius: radii.card,
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 15,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  passwordRow: {
    position: "relative",
  },
  passwordInput: {
    paddingRight: 46,
  },
  eye: {
    position: "absolute",
    right: 4,
    top: 0,
    bottom: spacing.md,
    width: 42,
    alignItems: "center",
    justifyContent: "center",
  },
});
