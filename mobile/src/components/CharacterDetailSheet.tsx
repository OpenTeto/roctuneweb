import React, { useState } from "react";
import { Pressable, Text } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { CharacterCard } from "../lib/schema";
import { Avatar, Button, Sheet } from "../ui";
import { colors, typography } from "../theme/tokens";

/**
 * Character detail sheet shared by the Characters tab and the chat header.
 * Round-3 UI introduced this sheet for character rows; chat now reuses it so
 * tapping the header identity opens the same view for the active character.
 * `onStartChat` is omitted when the reader is already inside a chat with this
 * character, which hides the quick-start action. `onEdit` (round 20) opens the
 * full character editor for the card, the mobile equivalent of web Studio's
 * Edit action.
 */
export function CharacterDetailSheet({
  visible,
  character,
  onClose,
  onStartChat,
  onEdit,
}: {
  visible: boolean;
  character: CharacterCard | null;
  onClose: () => void;
  onStartChat?: () => void;
  onEdit?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const close = () => {
    setExpanded(false);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close}>
      {character ? (
        <>
          <LinearGradient
            colors={[character.avatarColorHex + "55", "transparent"]}
            style={{ height: 120, alignItems: "center", justifyContent: "center", borderRadius: 18 }}
          >
            <Avatar character={character} size="lg" />
          </LinearGradient>
          <Text style={{ color: colors.white, fontFamily: typography.sansBold, fontSize: 22, textAlign: "center" }}>
            {character.name}
          </Text>
          {character.tagline ? (
            <Text style={{ color: colors.accentTint, textAlign: "center" }}>{character.tagline}</Text>
          ) : null}
          <Text
            numberOfLines={expanded ? undefined : 4}
            style={{ color: colors.alabaster200, fontFamily: typography.serif, fontSize: 15, lineHeight: 24 }}
          >
            {character.personality || character.backstory || character.scenario || "Ready to begin a new story."}
          </Text>
          <Pressable
            testID="character-detail-expand"
            accessibilityRole="button"
            accessibilityLabel={expanded ? "Show less" : "Read more"}
            hitSlop={8}
            onPress={() => setExpanded(!expanded)}
          >
            <Text style={{ color: colors.accent, fontFamily: typography.sansSemiBold }}>
              {expanded ? "Show less" : "Read more"}
            </Text>
          </Pressable>
          {onEdit ? (
            <Button
              title="Edit character"
              kind="secondary"
              testID="character-detail-edit"
              onPress={() => {
                close();
                onEdit();
              }}
            />
          ) : null}
          {onStartChat ? (
            <Button
              title="Start a story"
              onPress={() => {
                close();
                onStartChat();
              }}
            />
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}
