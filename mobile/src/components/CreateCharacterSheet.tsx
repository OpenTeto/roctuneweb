import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useApp } from "../state/AppContext";
import {
  Avatar,
  Button,
  ErrorNotice,
  Input,
  SegmentedControl,
} from "../ui";
import {
  APPLE_AVATAR_SWATCHES,
  resolveAvatarColorHex,
} from "../lib/avatar";
import { colors, radii, spacing, typography } from "../theme/tokens";

export interface CreateCharacterSheetProps {
  visible: boolean;
  onClose: () => void;
}

type Visibility = "private" | "public";

const DEFAULT_SWATCH = APPLE_AVATAR_SWATCHES[0].hex;

export function CreateCharacterSheet({
  visible,
  onClose,
}: CreateCharacterSheetProps) {
  const { saveCharacter } = useApp();
  const [name, setName] = useState("");
  const [personality, setPersonality] = useState("");
  const [greeting, setGreeting] = useState("");
  const [colorHex, setColorHex] = useState(DEFAULT_SWATCH);
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName("");
      setPersonality("");
      setGreeting("");
      setColorHex(DEFAULT_SWATCH);
      setVisibility("private");
      setBusy(false);
      setError(null);
    }
  }, [visible]);

  const trimmedName = name.trim();
  const trimmedPersonality = personality.trim();
  const trimmedGreeting = greeting.trim();
  const canSave =
    trimmedName.length > 0 &&
    trimmedPersonality.length > 0 &&
    trimmedGreeting.length > 0;

  async function handleSave() {
    if (busy) return;
    if (!trimmedName) {
      setError("Please enter a character name.");
      return;
    }
    if (!trimmedPersonality) {
      setError("Please add a short description or personality.");
      return;
    }
    if (!trimmedGreeting) {
      setError("Please add a greeting message.");
      return;
    }

    setError(null);
    setBusy(true);
    try {
      await saveCharacter({
        cardType: "CHARACTER",
        name: trimmedName,
        tagline: trimmedPersonality.slice(0, 120),
        personality: trimmedPersonality,
        backstory: "",
        appearance: "",
        scenario: "",
        firstMessage: trimmedGreeting,
        exampleDialogues: "",
        tags: [],
        customRules: "",
        avatarType: "INITIALS",
        avatarValue: "",
        avatarColorHex: resolveAvatarColorHex(colorHex, trimmedName),
        isPublic: visibility === "public",
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create character."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={st.scrim}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!busy) onClose();
          }}
        />
        <View style={st.sheet}>
          <View style={st.handle} />
          <View style={st.header}>
            <View style={{ flex: 1 }}>
              <Text style={st.title}>New character</Text>
              <Text style={st.subtitle}>
                Keep it minimal — you can refine details later.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onClose}
              hitSlop={8}
            >
              <Text style={st.cancelText}>Cancel</Text>
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={st.form}
            showsVerticalScrollIndicator={false}
          >
            {error ? <ErrorNotice message={error} /> : null}

            <View style={st.avatarSection}>
              <Avatar
                character={{
                  name: trimmedName || "?",
                  avatarType: "INITIALS",
                  avatarValue: "",
                  avatarColorHex: colorHex,
                }}
                size="lg"
              />
              <View style={st.swatchGrid}>
                {APPLE_AVATAR_SWATCHES.map((swatch) => {
                  const selected = swatch.hex === colorHex;
                  return (
                    <Pressable
                      key={swatch.hex}
                      accessibilityRole="button"
                      accessibilityLabel={`${swatch.label} avatar color`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setColorHex(swatch.hex);
                      }}
                      style={[
                        st.swatchRing,
                        selected && { borderColor: colors.white },
                      ]}
                    >
                      <View
                        style={[
                          st.swatchDot,
                          { backgroundColor: swatch.hex },
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Input
              label="Name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Kira"
              maxLength={120}
              returnKeyType="next"
            />

            <Input
              label="Short description / personality"
              value={personality}
              onChangeText={setPersonality}
              placeholder="Who are they, how do they talk and act?"
              multiline
              maxLength={6000}
              style={st.multiline}
            />

            <Input
              label="Greeting"
              value={greeting}
              onChangeText={setGreeting}
              placeholder="The first message they send when a chat starts…"
              multiline
              maxLength={8000}
              style={st.multiline}
            />

            <View style={st.fieldGroup}>
              <Text style={st.fieldLabel}>Visibility</Text>
              <SegmentedControl<Visibility>
                value={visibility}
                options={[
                  { value: "private", label: "Private" },
                  { value: "public", label: "Public" },
                ]}
                onChange={setVisibility}
              />
              <Text style={st.hint}>
                {visibility === "public"
                  ? "Visible to everyone in the community."
                  : "Only visible to your account."}
              </Text>
            </View>

            <Button
              title="Create character"
              kind="primary"
              busy={busy}
              disabled={!canSave}
              onPress={() => void handleSave()}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.scrim,
  },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.obsidian800,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian500,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  title: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 20,
  },
  subtitle: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12,
    marginTop: 2,
  },
  cancelText: {
    color: colors.accent,
    fontFamily: typography.sansSemiBold,
    fontSize: 14,
  },
  form: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  avatarSection: {
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  swatchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm,
  },
  swatchRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  swatchDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
    paddingTop: spacing.md,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: colors.alabaster300,
    fontFamily: typography.sansMedium,
    fontSize: 12,
  },
  hint: {
    color: colors.muted,
    fontFamily: typography.sans,
    fontSize: 12,
  },
});
