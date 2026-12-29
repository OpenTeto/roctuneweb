import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { Input } from "../../ui";
import { colors, layout, radii, typography } from "../../theme/tokens";

/** Mirrors the web composer's 32–144px growth band (≈5 lines at 22px leading). */
const CHAR_LIMIT = 2000;
const CHAR_WARN = 1600;

/** Bottom composer: persona/preset pickers, auto-growing draft input, send/stop pill. */
export const ChatComposer = memo(function ChatComposer({ draft, busy, onDraft, onSend, onStop, persona, presets, activePresetId, onPersona, onPreset }: { draft: string; busy: boolean; onDraft: (value: string) => void; onSend: () => void; onStop: () => void; persona: string; presets: string[]; activePresetId?: string; onPersona: () => void; onPreset: () => void }) {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const count = draft.length;
  const empty = !busy && draft.trim().length === 0;
  return <View style={styles.composerWrap}>
    <View style={styles.pickerRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose persona, current ${persona}`} hitSlop={4} onPress={onPersona} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>◉ {persona}</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose preset, current ${activePresetId || presets[0] || "Preset"}`} hitSlop={4} onPress={onPreset} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>✦ {activePresetId || presets[0] || "Preset"}</Text></Pressable>
    </View>
    <View style={styles.composer}>
      <Input value={draft} onChangeText={onDraft} placeholder="Write a message…" multiline maxLength={CHAR_LIMIT} accessibilityLabel="Message" style={{ flex: 1, maxHeight: layout.composeMaxHeight, textAlignVertical: "top", paddingTop: 9, paddingBottom: 9 }} onSubmitEditing={onSend} />
      {count > 0 && <Text style={[styles.charCount, count >= CHAR_WARN && styles.charCountWarn, count >= CHAR_LIMIT && styles.charCountLimit]} accessibilityLabel={`${count} of ${CHAR_LIMIT} characters`}>{count}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={busy ? "Stop generation" : "Send message"} accessibilityState={{ disabled: empty }} disabled={empty} hitSlop={6} onPress={busy ? onStop : onSend} onPressIn={() => { scale.value = withSpring(.94); }} onPressOut={() => { scale.value = withSpring(1); }}>
        <Animated.View style={[styles.sendButton, pressStyle, busy && styles.stopButton, empty && styles.sendDisabled]}>
          <Ionicons name={busy ? "stop" : "arrow-up"} size={19} color={colors.white} />
        </Animated.View>
      </Pressable>
    </View>
  </View>;
});

const styles = StyleSheet.create({
  composerWrap: { borderTopColor: colors.hairline, borderTopWidth: .5, paddingHorizontal: 10, paddingTop: 7 },
  pickerRow: { flexDirection: "row", gap: 7, paddingBottom: 6 },
  pickerChip: { borderRadius: radii.pill, backgroundColor: colors.obsidian750, paddingHorizontal: 10, paddingVertical: 5, maxWidth: 150 },
  pickerText: { fontFamily: typography.sansMedium, color: colors.alabaster200, fontSize: 11 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 5, borderWidth: .5, borderColor: colors.hairline, borderRadius: 24 },
  charCount: { fontFamily: typography.mono, fontSize: 10, color: colors.muted, paddingBottom: 7 },
  charCountWarn: { color: colors.accent },
  charCountLimit: { color: colors.danger },
  sendButton: { width: 36, height: 36, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent },
  /** Web disabled send: `bg-[#2C2C2E] text-[#636366]`. */
  sendDisabled: { backgroundColor: colors.obsidian700 },
  stopButton: { backgroundColor: colors.danger },
});
