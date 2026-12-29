import React, { memo } from "react";
import { Image, Linking, Text, View } from "react-native";
import type { ChatBubbleSegment } from "../lib/llm/config";
import { getSpeakerColorTheme, getSpeakerInitials } from "../lib/chat/speakerColors";
import { getSideCharacterAvatar } from "../lib/chat/npcAvatars";
import { colors, radii, typography } from "../theme/tokens";

function InlineText({ text, action = false }: { text: string; action?: boolean }) {
  const pieces = text.split(/(https?:\/\/[^\s)]+|\*\*[^*\n]+\*\*|\*[^*\n]+\*|"[^"\n]+"|“[^”\n]+”)/g);
  return <Text style={{ color: action ? colors.alabaster300 : colors.white, fontStyle: action ? "italic" : "normal" }}>{pieces.map((part, i) => {
    if (/^https?:\/\//.test(part)) return <Text key={i} style={{ color: colors.accentTint, textDecorationLine: "underline" }} onPress={() => void Linking.openURL(part)}>{part}</Text>;
    if (/^\*\*.+\*\*$/.test(part)) return <Text key={i} style={{ fontWeight: "700" }}>{part.slice(2, -2)}</Text>;
    if (/^\*.+\*$/.test(part)) return <Text key={i} style={{ fontWeight: "600" }}>{part.slice(1, -1)}</Text>;
    if (/^(".+"|“.+”)$/.test(part)) return <Text key={i} style={{ color: "#E4E4E7", fontWeight: "600" }}>{part}</Text>;
    return <Text key={i}>{part}</Text>;
  })}</Text>;
}

export const ChatMessageSegments = memo(function ChatMessageSegments({ segments, isUser, mainName, sideAvatars }: { segments: ChatBubbleSegment[]; isUser: boolean; mainName: string; sideAvatars?: Record<string, string> }) {
  return <View style={{ gap: 6, alignItems: isUser ? "flex-end" : "flex-start" }}>{segments.map((segment, index) => {
    if (segment.kind === "action") return <View key={`${index}-action`} style={{ paddingHorizontal: 8, maxWidth: "100%" }}><InlineText text={segment.text} action /></View>;
    const speaker = segment.speaker?.trim();
    const npc = !!speaker && speaker.toLowerCase() !== mainName.trim().toLowerCase();
    const theme = npc ? getSpeakerColorTheme(speaker!) : null;
    const avatar = npc ? getSideCharacterAvatar(sideAvatars, speaker) : null;
    return <View key={`${index}-dialogue`} style={{ maxWidth: "100%", gap: 4 }}>
      {npc && <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 3 }}>{avatar ? <Image source={{ uri: avatar }} alt={`${speaker} avatar`} accessibilityLabel={`${speaker} avatar`} style={{ width: 22, height: 22, borderRadius: 11 }} /> : <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme!.hex, alignItems: "center", justifyContent: "center" }}><Text style={{ color: colors.white, fontSize: 9, fontWeight: "700" }}>{getSpeakerInitials(speaker!)}</Text></View>}<Text style={{ color: theme!.nameHex, fontSize: 11, fontFamily: typography.sansSemiBold }}>{speaker}</Text></View>}
      <View style={{ backgroundColor: isUser ? colors.userBubble : theme?.bubbleBgHex || colors.assistantBubble, borderWidth: theme ? 1 : 0, borderColor: theme?.bubbleBorderHex, borderRadius: radii.bubble, borderBottomLeftRadius: !isUser ? radii.bubbleTail : radii.bubble, borderBottomRightRadius: isUser ? radii.bubbleTail : radii.bubble, paddingHorizontal: 15, paddingVertical: 9 }}><Text style={{ fontFamily: isUser ? typography.sans : typography.serif, fontSize: 15, lineHeight: 22, color: colors.white }}><InlineText text={segment.text} /></Text></View>
    </View>;
  })}</View>;
});
