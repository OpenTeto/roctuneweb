import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { CharacterCard } from "../lib/schema";
import type { UserTierSnapshot } from "../lib/tiers/config";
import type { ContextBreakdown } from "../lib/llm/config";
import { Avatar } from "../ui";
import { colors, radii, typography } from "../theme/tokens";

/**
 * Web-parity chat header (ChatView top bar): character identity on the left,
 * Inspector / export / tier badge / remaining-quota chip on the right, with a
 * muted mono context-token meter beneath it.
 */
export function ChatHeader({
  character,
  title,
  tier,
  breakdown,
  onBack,
  onShowCharacter,
  onExport,
  onInspector,
}: {
  character: Pick<CharacterCard, "name" | "avatarType" | "avatarValue" | "avatarColorHex">;
  title: string;
  tier: UserTierSnapshot;
  breakdown: ContextBreakdown | null;
  onBack: () => void;
  onShowCharacter: () => void;
  onExport: () => void;
  onInspector: () => void;
}) {
  const remaining = tier.remaining;
  const dailyLimit = tier.dailyLimit ?? 0;
  const quotaText = remaining === null ? "∞" : String(remaining);
  const quotaColor =
    remaining === null
      ? colors.accentTint
      : remaining === 0
        ? colors.danger
        : dailyLimit > 0 && remaining / dailyLimit <= 0.2
          ? colors.warning
          : colors.alabaster200;

  const total = breakdown?.totalTokens ?? 0;
  const limit = breakdown?.contextLimit ?? 0;
  const usableBudget = Math.max(1, limit - (breakdown?.reserveTokens ?? 0));
  const usageRatio = breakdown ? total / usableBudget : 0;
  const meterColor =
    usageRatio >= 0.95
      ? colors.danger
      : usageRatio >= 0.9
        ? colors.warning
        : colors.alabaster400;
  const compact = (n: number) =>
    n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={onBack}>
          <Ionicons name="chevron-back" size={25} color={colors.accent} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show character ${character.name}`}
          onPress={onShowCharacter}
          style={styles.identity}
        >
          <Avatar character={character} size="sm" />
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={styles.name}>{character.name}</Text>
            <Text numberOfLines={1} style={styles.title}>{title}</Text>
          </View>
        </Pressable>
        <View style={styles.controls}>
          <View style={styles.tierBadge}>
            <Text style={styles.tierText}>{tier.label.toUpperCase()}</Text>
          </View>
          <View
            accessibilityLabel={
              remaining === null
                ? "Unlimited messages remaining"
                : `${remaining} messages remaining today`
            }
            style={styles.quotaChip}
          >
            <Text style={[styles.quotaText, { color: quotaColor }]}>{quotaText}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Export chat" hitSlop={8} onPress={onExport}>
            <Ionicons name="share-outline" size={21} color={colors.accent} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tier.limits.allowInspector ? "Open Inspector" : "Open Inspector (locked on current plan)"}
            hitSlop={8}
            onPress={onInspector}
            style={styles.inspectorButton}
          >
            <Ionicons name="options-outline" size={22} color={colors.accent} />
            {!tier.limits.allowInspector && (
              <Ionicons name="lock-closed" size={10} color={colors.alabaster400} style={styles.lock} />
            )}
          </Pressable>
        </View>
      </View>
      {breakdown ? (
        <View style={styles.meterRow}>
          <Text
            accessibilityLabel={`Context ${total} of ${limit} tokens used`}
            style={[styles.meter, { color: meterColor }]}
          >
            ≈{compact(total)} / {compact(limit)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 5, gap: 3 },
  bar: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: radii.card,
    backgroundColor: colors.obsidian850,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
  },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  identityText: { flex: 1, minWidth: 0 },
  name: { color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 14 },
  title: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 11, marginTop: 1 },
  controls: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  tierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
  },
  tierText: { color: colors.accentTint, fontFamily: typography.monoMedium, fontSize: 9, letterSpacing: 0.4 },
  quotaChip: {
    minWidth: 30,
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian750,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
  },
  quotaText: { fontFamily: typography.monoMedium, fontSize: 10 },
  inspectorButton: { flexDirection: "row", alignItems: "flex-start" },
  lock: { marginLeft: -4, marginTop: 1 },
  meterRow: { alignItems: "flex-end", paddingRight: 6 },
  meter: { fontFamily: typography.mono, fontSize: 9.5 },
});
