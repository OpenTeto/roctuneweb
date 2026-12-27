import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";

import { useApp } from "../state/AppContext";
import LoginScreen from "../screens/LoginScreen";
import { colors, spacing, typography } from "../theme/tokens";

/**
 * Auth-gated entry: mirrors web `AuthGate` — boot → login → tabs.
 */
export default function IndexScreen() {
  const { authStatus } = useApp();

  if (authStatus === "booting") {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={styles.note}>Connecting to Norys…</Text>
      </View>
    );
  }

  if (authStatus === "signedOut") {
    return <LoginScreen />;
  }

  return <Redirect href="/(tabs)/chats" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.md,
  },
  note: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
  },
});
