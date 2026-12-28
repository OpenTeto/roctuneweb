import React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { CharacterCard } from "../lib/schema";
import type { UserTierSnapshot } from "../lib/tiers/config";
import type { ContextBreakdown } from "../lib/llm/config";
import { ContextTokenMeter } from "./ContextTokenMeter";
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
  onRename,
  onDelete,
  onExport,
  onInspector,
}: {
  character: Pick<CharacterCard, "name" | "avatarType" | "avatarValue" | "avatarColorHex">;
  title: string;
  tier: UserTierSnapshot;
  breakdown: ContextBreakdown | null;
  onBack: () => void;
  onShowCharacter: () => void;
  onRename: () => void;
  onDelete: () => void;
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

  // Mirrors web ChatView's session menu semantics (rename / delete) using the
  // same native action sheet pattern as message actions. Rename opens a modal
  // and Delete opens a second Alert, so both wait for the sheet to finish
  // dismissing (Android drops a modal opened while an Alert is still closing).
  // Deferring one frame via setTimeout is enough on both platforms.
  const afterSheet = (fn: () => void) => () => { setTimeout(fn, 250); };
  const onTitleActions = () => {
    Alert.alert(title, undefined, [
      { text: "Rename chat", onPress: afterSheet(onRename) },
      { text: "Delete chat", style: "destructive", onPress: afterSheet(onDelete) },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={onBack}>
          <Ionicons name="chevron-back" size={25} color={colors.accent} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show character ${character.name}`}
          accessibilityHint="Opens the character tab"
          onPress={onShowCharacter}
          style={styles.avatarButton}
        >
          <Avatar character={character} size="sm" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Chat actions for ${title}`}
          accessibilityHint="Rename or delete this chat"
          onPress={onTitleActions}
          style={styles.identity}
        >
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={styles.name}>{character.name}</Text>
            <Text numberOfLines={1} style={styles.title}>{title}</Text>
          </View>
          <Ionicons name="ellipsis-horizontal" size={15} color={colors.alabaster400} />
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
          <ContextTokenMeter breakdown={breakdown} />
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
  avatarButton: { flexShrink: 0 },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 },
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
});
