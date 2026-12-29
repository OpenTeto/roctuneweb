import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useApp } from "../state/AppContext";
import { Avatar, Button, ErrorNotice, Input } from "../ui";
import { APPLE_AVATAR_SWATCHES, resolveAvatarColorHex } from "../lib/avatar";
import { reportClientError } from "../lib/errors";
import { fetchWithAppwriteAuth } from "../lib/appwrite/client";
import { normalizeNpcProfiles, type NpcProfile } from "../lib/llm/config";
import type { CharacterCard, CharacterCardInput } from "../lib/schema";
import { colors, radii, spacing, typography } from "../theme/tokens";

/**
 * Mobile port of web `src/components/CardEditorModal.tsx`: the full Studio
 * character editor (name*, tagline, personality, appearance, backstory,
 * scenario, first message, example dialogues, system prompt/custom rules,
 * tags, avatar + colour, side-character passthrough).
 *
 * Labels, placeholders, the required-name validation, the 15-tag cap and the
 * per-field length limits mirror web; the same clamps also live in
 * `saveCharacterCard`. Web's image file-picker is replaced by an avatar image
 * URL field + live preview because the app has no image-picker dependency.
 * Side-character editing (web's NPC rows) stays a documented web-only leftover.
 */
export interface CharacterEditorSheetProps {
  visible: boolean;
  initialCard?: CharacterCard | null;
  initialDraft?: Partial<CharacterCardInput> | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}

export function CharacterEditorSheet(props: CharacterEditorSheetProps) {
  if (!props.visible) return null;
  return (
    <CharacterEditorForm
      key={props.initialCard?.id ?? "new"}
      initialCard={props.initialCard ?? null}
      initialDraft={props.initialDraft ?? null}
      onClose={props.onClose}
      onSaved={props.onSaved}
    />
  );
}

function CharacterEditorForm({
  initialCard,
  initialDraft,
  onClose,
  onSaved,
}: {
  initialCard: CharacterCard | null;
  initialDraft: Partial<CharacterCardInput> | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { saveCharacter } = useApp();
  const [name, setName] = useState(initialCard?.name ?? initialDraft?.name ?? "");
  const [tagline, setTagline] = useState(
    initialCard?.tagline ?? initialDraft?.tagline ?? ""
  );
  const [personality, setPersonality] = useState(
    initialCard?.personality ?? initialDraft?.personality ?? ""
  );
  const [appearance, setAppearance] = useState(
    initialCard?.appearance ?? initialDraft?.appearance ?? ""
  );
  const [backstory, setBackstory] = useState(
    initialCard?.backstory ?? initialDraft?.backstory ?? ""
  );
  const [scenario, setScenario] = useState(
    initialCard?.scenario ?? initialDraft?.scenario ?? ""
  );
  const [firstMessage, setFirstMessage] = useState(
    initialCard?.firstMessage ?? initialDraft?.firstMessage ?? ""
  );
  const [exampleDialogues, setExampleDialogues] = useState(
    initialCard?.exampleDialogues ?? initialDraft?.exampleDialogues ?? ""
  );
  const [customRules, setCustomRules] = useState(
    initialCard?.customRules ?? initialDraft?.customRules ?? ""
  );
  const [tagsRaw, setTagsRaw] = useState(() => {
    const tags = initialCard?.tags ?? initialDraft?.tags;
    return Array.isArray(tags) ? tags.join(", ") : "";
  });
  const [avatarUrl, setAvatarUrl] = useState(
    initialDraft?.avatarType && initialDraft.avatarType !== "INITIALS"
      ? initialDraft.avatarValue ?? ""
      : ""
  );
  const [savedImage, setSavedImage] = useState(
    initialCard && initialCard.avatarType !== "INITIALS"
      ? initialCard.avatarValue
      : ""
  );
  const [colorHex, setColorHex] = useState(
    resolveAvatarColorHex(
      initialCard?.avatarColorHex ?? initialDraft?.avatarColorHex,
      initialCard?.name ?? initialDraft?.name ?? "New"
    )
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftSideCharacters, setDraftSideCharacters] = useState<NpcProfile[]>(
    normalizeNpcProfiles(initialDraft?.sideCharacters ?? [], 6)
  );
  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);

  /** Web CardEditorModal "Draft fields from a short prompt" helper. */
  const handleAiDraft = async () => {
    const idea = aiIdea.trim();
    if (!idea || generating || busy) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardType: initialCard?.cardType ?? "CHARACTER",
          idea,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        card?: Partial<CharacterCardInput>;
      };
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const c = data.card;
      if (c) {
        setName(c.name || "");
        setTagline(c.tagline || "");
        setPersonality(c.personality || "");
        setAppearance(c.appearance || "");
        setBackstory(c.backstory || "");
        setScenario(c.scenario || "");
        setFirstMessage(c.firstMessage || "");
        setExampleDialogues(c.exampleDialogues || "");
        setCustomRules(c.customRules || "");
        setTagsRaw(Array.isArray(c.tags) ? c.tags.join(", ") : "");
        if (Array.isArray(c.sideCharacters)) {
          setDraftSideCharacters(normalizeNpcProfiles(c.sideCharacters, 6));
        }
        if (!initialCard && c.name) {
          setColorHex(resolveAvatarColorHex(undefined, c.name));
        }
        setAiIdea("");
      }
    } catch (err) {
      setError(reportClientError("NOR-302", err));
    } finally {
      setGenerating(false);
    }
  };

  const typedUrl = avatarUrl.trim();
  const avatarValue = typedUrl || savedImage;
  const sideCharacters = normalizeNpcProfiles(
    draftSideCharacters.length > 0
      ? draftSideCharacters
      : initialCard?.sideCharacters ?? initialDraft?.sideCharacters ?? [],
    6
  );
  const sideCharacterAvatars =
    initialCard?.sideCharacterAvatars ?? initialDraft?.sideCharacterAvatars ?? {};

  const handleSave = async () => {
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Name is required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await saveCharacter(
        {
          cardType: initialCard?.cardType ?? initialDraft?.cardType ?? "CHARACTER",
          name: trimmedName,
          tagline: tagline.trim(),
          personality: personality.trim(),
          appearance: appearance.trim(),
          backstory: backstory.trim(),
          scenario: scenario.trim(),
          firstMessage: firstMessage.trim(),
          exampleDialogues: exampleDialogues.trim(),
          tags: tagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 15),
          customRules: customRules.trim(),
          sideCharacters,
          sideCharacterAvatars,
          avatarType: avatarValue ? "BASE64" : "INITIALS",
          avatarValue,
          avatarColorHex: resolveAvatarColorHex(colorHex, trimmedName),
          ...(initialCard ? {} : { isPublic: false }),
        },
        initialCard?.id
      );
      onSaved?.(id);
      onClose();
    } catch (err) {
      setError(reportClientError("NOR-203", err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              disabled={busy}
              onPress={onClose}
              hitSlop={8}
            >
              <Text style={st.cancelText}>Cancel</Text>
            </Pressable>
            <Text style={st.title} numberOfLines={1}>
              {initialCard ? `Edit ${initialCard.name}` : "New character & story"}
            </Text>
            <View style={{ width: 56 }} />
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={st.form}
            showsVerticalScrollIndicator={false}
          >
            {error ? <ErrorNotice message={error} /> : null}

            {/* Inline AI draft helper — web CardEditorModal parity */}
            <View style={st.aiBox}>
              <Text style={st.aiLabel}>Draft fields from a short prompt</Text>
              <View style={st.aiRow}>
                <TextInput
                  testID="character-editor-ai-idea"
                  accessibilityLabel="Draft fields from a short prompt"
                  value={aiIdea}
                  onChangeText={setAiIdea}
                  placeholder="e.g. Night-shift diner cook who quietly runs an underground courier drop…"
                  placeholderTextColor={colors.alabaster400}
                  editable={!generating && !busy}
                  style={st.aiInput}
                />
                <Pressable
                  testID="character-editor-ai-draft"
                  accessibilityRole="button"
                  accessibilityLabel="Draft with AI"
                  disabled={generating || !aiIdea.trim() || busy}
                  onPress={() => void handleAiDraft()}
                  style={[
                    st.aiBtn,
                    (generating || !aiIdea.trim() || busy) && { opacity: 0.5 },
                  ]}
                >
                  <Text style={st.aiBtnText}>
                    {generating ? "Generating…" : "Draft with AI"}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={st.avatarSection}>
              <Avatar
                character={{
                  name: name.trim() || "New",
                  avatarType: avatarValue ? "BASE64" : "INITIALS",
                  avatarValue,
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
                      accessibilityLabel={`Color ${swatch.label}`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setColorHex(swatch.hex);
                      }}
                      style={[st.swatchRing, selected && { borderColor: colors.white }]}
                    >
                      <View style={[st.swatchDot, { backgroundColor: swatch.hex }]} />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Input
              label="Avatar image URL (optional)"
              value={avatarUrl}
              onChangeText={setAvatarUrl}
              placeholder="https://… — leave empty to use initials"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={2048}
              testID="character-editor-avatar-url"
            />
            {savedImage && avatarUrl.trim() !== savedImage ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove avatar image"
                hitSlop={8}
                onPress={() => {
                  setAvatarUrl("");
                  setSavedImage("");
                }}
              >
                <Text style={st.removeImage}>Remove image</Text>
              </Pressable>
            ) : null}

            <Input
              label="Name *"
              value={name}
              onChangeText={setName}
              placeholder="Character & story title…"
              maxLength={120}
              testID="character-editor-name"
            />

            <Input
              label="Tagline"
              value={tagline}
              onChangeText={setTagline}
              placeholder="Short one-line hook…"
              maxLength={280}
            />

            <Input
              label="Tags (comma-separated)"
              value={tagsRaw}
              onChangeText={setTagsRaw}
              placeholder="modern, noir, slice-of-life…"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Input
              label="Personality"
              value={personality}
              onChangeText={setPersonality}
              placeholder="Traits, speech patterns, flaws, habits…"
              multiline
              maxLength={6000}
              style={st.multiline}
            />

            <Input
              label="Appearance"
              value={appearance}
              onChangeText={setAppearance}
              placeholder="Visual details, clothes, posture…"
              multiline
              maxLength={3000}
              style={st.multiline}
            />

            <Input
              label="Backstory"
              value={backstory}
              onChangeText={setBackstory}
              placeholder="Background history and motivations…"
              multiline
              maxLength={8000}
              style={st.multiline}
            />

            <Input
              label="Scenario / Opening context (supports {{user}} & {{char}})"
              value={scenario}
              onChangeText={setScenario}
              placeholder="Where the scene starts and what is happening…"
              multiline
              maxLength={6000}
              style={st.multiline}
            />

            <Input
              label="First greeting message"
              value={firstMessage}
              onChangeText={setFirstMessage}
              placeholder="Opening line sent when starting a new chat…"
              multiline
              maxLength={8000}
              style={st.multiline}
            />

            <Input
              label="Example dialogues"
              value={exampleDialogues}
              onChangeText={setExampleDialogues}
              placeholder="{{user}}: …"
              multiline
              maxLength={8000}
              style={[st.multiline, st.mono]}
            />

            <Input
              label="System prompt / custom card rules"
              value={customRules}
              onChangeText={setCustomRules}
              placeholder="Optional formatting or lore constraints…"
              multiline
              maxLength={6000}
              style={st.multiline}
            />

            {sideCharacters.length > 0 ? (
              <Text style={st.hint}>
                {`${sideCharacters.length} side character${
                  sideCharacters.length === 1 ? "" : "s"
                } kept from the card (side-character editing is Studio-only for now).`}
              </Text>
            ) : null}

            <Button
              title={busy ? "Saving…" : initialCard ? "Save changes" : "Save card"}
              kind="primary"
              busy={busy}
              disabled={!name.trim() || busy}
              testID="character-editor-save"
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
    maxHeight: "92%",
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
    flex: 1,
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 17,
    textAlign: "center",
  },
  cancelText: {
    color: colors.accent,
    fontFamily: typography.sans,
    fontSize: 15,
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
  removeImage: {
    color: colors.danger,
    fontFamily: typography.sansMedium,
    fontSize: 13,
  },
  aiBox: {
    gap: spacing.sm,
    backgroundColor: colors.obsidian800,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    padding: spacing.md,
  },
  aiLabel: {
    color: colors.accent,
    fontFamily: typography.sansMedium,
    fontSize: 13,
  },
  aiRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  aiInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: radii.input,
    backgroundColor: colors.obsidian700,
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  aiBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
    alignItems: "center",
    justifyContent: "center",
  },
  aiBtnText: {
    color: colors.accent,
    fontFamily: typography.sansSemiBold,
    fontSize: 13,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
    paddingTop: spacing.md,
  },
  mono: {
    fontFamily: typography.mono,
    fontSize: 13,
  },
  hint: {
    color: colors.muted,
    fontFamily: typography.sans,
    fontSize: 12,
  },
});
