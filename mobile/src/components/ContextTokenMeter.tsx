import React, { memo } from "react";
import { StyleSheet, Text } from "react-native";
import type { ContextBreakdown } from "../lib/llm/config";
import { colors, typography } from "../theme/tokens";

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/**
 * Compact mono context meter ("≈Nk / max") for the chat header.
 * Uses the same 90% auto-summary threshold as web ChatView; the meter turns
 * warning at that point and danger near the hard limit.
 */
export const ContextTokenMeter = memo(function ContextTokenMeter({ breakdown }: { breakdown: ContextBreakdown | null }) {
  if (!breakdown) return null;
  const { totalTokens, contextLimit, reserveTokens } = breakdown;
  const usableBudget = Math.max(1, contextLimit - reserveTokens);
  const usageRatio = totalTokens / usableBudget;
  const color = usageRatio >= 0.95 ? colors.danger : usageRatio >= 0.9 ? colors.warning : colors.alabaster400;
  return (
    <Text
      accessibilityLabel={`Context ${totalTokens} of ${contextLimit} tokens used`}
      style={[styles.meter, { color }]}
    >
      ≈{compact(totalTokens)} / {compact(contextLimit)}
    </Text>
  );
});

const styles = StyleSheet.create({
  meter: { fontFamily: typography.mono, fontSize: 9.5 },
});
