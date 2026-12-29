import React, { memo } from "react";
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Input } from "../../ui";
import { colors, radii, typography } from "../../theme/tokens";
import { splitIntoChatSegments } from "../../lib/llm/config";
import type { ChatMessage } from "../../lib/schema";
import { ChatMessageSegments } from "../ChatMessageSegments";

/**
 * One transcript row: speaker label, segmented bubble, long-press actions,
 * swipe between responses, inline edit form and the streaming/regenerate
 * placeholder for the row currently being generated.
 */
export const MessageRow = memo(function MessageRow({ item, text, mainName, sideAvatars, editing, editText, busyEdit, streamState, streamText, isGrouped, onEditText, onSaveEdit, onCancelEdit, onLongPress, onSwipe }: { item: ChatMessage; text: string; mainName: string; sideAvatars?: Record<string, string>; editing: boolean; editText: string; busyEdit: boolean; streamState?: "regenerate" | "continue"; streamText: string; isGrouped: boolean; onEditText: (value: string) => void; onSaveEdit: (item: ChatMessage, regenerate: boolean) => void; onCancelEdit: () => void; onLongPress: (item: ChatMessage) => void; onSwipe: (item: ChatMessage, dx: number) => void }) {
  const swipePan = PanResponder.create({ onStartShouldSetPanResponder: () => false, onMoveShouldSetPanResponder: (_e, g) => !editing && item.role === "ASSISTANT" && item.swipes.length > 1 && Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2, onPanResponderRelease: (_e, g) => onSwipe(item, g.dx) });
  const isUser = item.role === "USER";
  const segments = splitIntoChatSegments(text, isUser, { mainCharacterName: mainName });
  const editControls = <View style={styles.editActions}>
    <Pressable accessibilityRole="button" accessibilityLabel="Cancel edit" onPress={onCancelEdit} style={styles.editBtn}><Text style={styles.editBtnText}>Cancel</Text></Pressable>
    {isUser ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Save only" onPress={() => onSaveEdit(item, false)} style={styles.editBtn}><Text style={styles.editBtnText}>Save only</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Save and regenerate" disabled={busyEdit} onPress={() => onSaveEdit(item, true)} style={[styles.editBtn, styles.editPrimary, busyEdit && { opacity: .5 }]}><Text style={[styles.editBtnText, { color: colors.white }]}>Save &amp; Regenerate</Text></Pressable>
    </> : <Pressable accessibilityRole="button" accessibilityLabel="Save edit" onPress={() => onSaveEdit(item, false)} style={[styles.editBtn, styles.editPrimary]}><Text style={[styles.editBtnText, { color: colors.white }]}>Save</Text></Pressable>}
  </View>;
  const liveText = streamState === "regenerate" ? streamText : streamState === "continue" ? `${text}${text && streamText ? (text.endsWith(" ") || text.endsWith("\n") ? "" : " ") : ""}${streamText}` : "";
  return <View style={[styles.messageRow, item.role === "USER" ? styles.userRow : styles.assistantRow, !isGrouped && styles.groupStart]} {...swipePan.panHandlers}>
    {!isUser && !isGrouped && <Text style={styles.speakerLabel}>{mainName}</Text>}
    {streamState ? <View style={styles.messageContent} accessibilityLabel={streamState === "continue" ? "Continuing response" : "Regenerating response"}>
      {liveText ? <ChatMessageSegments segments={splitIntoChatSegments(liveText, false, { mainCharacterName: mainName, isStreaming: true })} isUser={false} mainName={mainName} sideAvatars={sideAvatars} /> : <View style={styles.inlineTyping}><ActivityIndicator size="small" color={colors.accent} /></View>}
      {!!liveText && <Text style={{ color: colors.accent }}>▍</Text>}
    </View> : editing ? <View style={{ flex: 1, gap: 8, minWidth: 260 }}>
      <Input value={editText} onChangeText={onEditText} multiline accessibilityLabel="Edit message content" placeholder="Edit message…" style={{ minHeight: 96, textAlignVertical: "top", paddingTop: 10 }} />
      {editControls}
    </View> : <View style={styles.messageContent}><Pressable onLongPress={() => onLongPress(item)} delayLongPress={360} style={{ flex: 1 }}><ChatMessageSegments segments={segments} isUser={isUser} mainName={mainName} sideAvatars={sideAvatars} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Message actions" hitSlop={10} onPress={() => onLongPress(item)} style={styles.actionButton}><Ionicons name="ellipsis-horizontal" size={17} color={colors.alabaster400} /></Pressable></View>}
    {!editing && !streamState && <Text style={styles.meta}>{new Date(item.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · {text.trim()?Math.ceil(text.trim().split(/\\s+/).length*1.35):0} tok</Text>}
    {!editing && !streamState && item.role === "ASSISTANT" && item.swipes.length > 1 && <View style={styles.swipeControls}><Pressable accessibilityRole="button" accessibilityLabel="Previous response" onPress={() => onSwipe(item, 1)} hitSlop={14}><Ionicons name="chevron-back" size={16} color={colors.alabaster200}/></Pressable><Text style={styles.swipeHint}>{item.activeSwipeIndex + 1}/{item.swipes.length}</Text><Pressable accessibilityRole="button" accessibilityLabel="Next response" onPress={() => onSwipe(item, -1)} hitSlop={14}><Ionicons name="chevron-forward" size={16} color={colors.alabaster200}/></Pressable></View>}
  </View>;
});

const styles = StyleSheet.create({
  messageRow: { maxWidth: "92%" },
  groupStart: { marginTop: 12 },
  userRow: { alignSelf: "flex-end" },
  assistantRow: { alignSelf: "flex-start" },
  inlineTyping: { paddingVertical: 2, paddingRight: 4 },
  speakerLabel: { fontFamily: typography.sansMedium, color: colors.alabaster400, fontSize: 11, marginLeft: 4, marginBottom: 1 },
  messageContent: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  actionButton: { paddingHorizontal: 5, paddingVertical: 4 },
  meta: { color: colors.muted, fontFamily: typography.mono, fontSize: 9, marginTop: 3, marginHorizontal: 4 },
  swipeHint: { color: colors.alabaster400, fontFamily: typography.mono, fontSize: 10 },
  swipeControls: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 12, marginTop: 4 },
  editActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
  editBtn: { minHeight: 36, paddingHorizontal: 14, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.obsidian700 },
  editBtnText: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 12 },
  editPrimary: { backgroundColor: colors.accent },
});
