import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "../theme/tokens";

/**
 * Phase-1 placeholder entry. Replaced by the auth-gated entry in Phase 2/3.
 */
export default function IndexScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.wordmark}>Norys</Text>
      <Text style={styles.note}>Setting things up…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  wordmark: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 34,
    letterSpacing: -1,
  },
  note: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
  },
});
