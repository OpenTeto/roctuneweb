import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { Input } from "../../ui";
import { colors, layout, radii, typography } from "../../theme/tokens";

/** Bottom composer: persona/preset pickers, auto-growing draft input, send/stop pill. */
export const ChatComposer = memo(function ChatComposer({ draft, busy, onDraft, onSend, onStop, persona, presets, activePresetId, onPersona, onPreset }: { draft: string; busy: boolean; onDraft: (value: string) => void; onSend: () => void; onStop: () => void; persona: string; presets: string[]; activePresetId?: string; onPersona: () => void; onPreset: () => void }) {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const count = draft.length;
  return <View style={styles.composerWrap}>
    <View style={styles.pickerRow}>
      <Pressable onPress={onPersona} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>◉ {persona}</Text></Pressable>
      <Pressable onPress={onPreset} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>✦ {activePresetId || presets[0] || "Preset"}</Text></Pressable>
    </View>
    <View style={styles.composer}>
      <Input value={draft} onChangeText={onDraft} placeholder="Write a message…" multiline style={{ flex: 1, maxHeight: layout.composeMaxHeight }} onSubmitEditing={onSend} />
      {count > 0 && <Text style={styles.charCount}>{count}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={busy ? "Stop generation" : "Send message"} onPress={busy ? onStop : onSend} onPressIn={() => { scale.value = withSpring(.94); }} onPressOut={() => { scale.value = withSpring(1); }}>
        <Animated.View style={[styles.sendButton, pressStyle, busy && styles.stopButton, { opacity: !busy && !draft.trim() ? .48 : 1 }]}>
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
  sendButton: { width: 36, height: 36, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent },
  stopButton: { backgroundColor: colors.danger },
});
