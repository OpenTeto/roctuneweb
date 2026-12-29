import React, { useEffect, useState } from "react";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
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
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useApp } from "../state/AppContext";
import { Avatar, Button, ErrorNotice, Input, SegmentedControl } from "../ui";
import { APPLE_AVATAR_SWATCHES, resolveAvatarColorHex } from "../lib/avatar";
import { reportClientError } from "../lib/errors";
import { fetchWithAppwriteAuth } from "../lib/appwrite/client";
import { normalizeNpcProfiles, type NpcProfile } from "../lib/llm/config";
import { pickCardAvatar, pickNpcAvatar, sideCharacterAvatarKey } from "../lib/avatarImage";
import { getSideCharacterAvatar, type SideCharacterAvatarMap } from "../lib/chat/npcAvatars";
import type { CardType, CharacterCard, CharacterCardInput } from "../lib/schema";
import { colors, motion, radii, spacing, typography } from "../theme/tokens";

const MAX_SIDE_CHARACTERS = 6;
type EditorSectionKey = "core" | "roleplay" | "advanced";
const EMPTY_NPC_DRAFT: NpcProfile = {
  name: "",
  role: "",
  personality: "",
  appearance: "",
};

/**
 * Mobile port of web `src/components/CardEditorModal.tsx`: the full Studio
 * character editor (name*, tagline, personality, appearance, backstory,
 * scenario, first message, example dialogues, system prompt/custom rules,
 * tags, avatar + colour, side characters).
 *
 * Labels, placeholders, the required-name validation, the 15-tag cap and the
 * per-field length limits mirror web; the same clamps also live in
 * `saveCharacterCard`. Web's image file-picker is mirrored with
 * expo-image-picker + expo-image-manipulator (`lib/avatarImage.ts`: 256px /
 * JPEG 0.82 card, 128px / 0.80 NPC, same 340000 / 120000 char budgets); the
 * URL field stays as an alternative. Side characters reuse web's `NpcProfile`
 * shape and its 6-entry cap, with the per-NPC `sideCharacterAvatars` map.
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
  const [cardType, setCardType] = useState<CardType>(
    initialCard?.cardType ?? initialDraft?.cardType ?? "CHARACTER"
  );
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
  const [sideCharacters, setSideCharacters] = useState<NpcProfile[]>(() =>
    normalizeNpcProfiles(
      initialCard?.sideCharacters ?? initialDraft?.sideCharacters ?? [],
      MAX_SIDE_CHARACTERS
    )
  );
  const [showNpcForm, setShowNpcForm] = useState(false);
  const [editingNpcName, setEditingNpcName] = useState<string | null>(null);
  const [npcDraft, setNpcDraft] = useState<NpcProfile>(EMPTY_NPC_DRAFT);
  const [sideCharacterAvatars, setSideCharacterAvatars] = useState<SideCharacterAvatarMap>(
    () => ({ ...(initialCard?.sideCharacterAvatars ?? initialDraft?.sideCharacterAvatars ?? {}) })
  );
  const [pickingAvatar, setPickingAvatar] = useState(false);
  const [pickedBase64, setPickedBase64] = useState(false);
  const [pickingNpcKey, setPickingNpcKey] = useState<string | null>(null);
  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [openSections, setOpenSections] = useState<Record<EditorSectionKey, boolean>>({
    core: true,
    roleplay: true,
    advanced: false,
  });
  const toggleSection = (key: EditorSectionKey) => {
    void Haptics.selectionAsync();
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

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
          cardType,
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
          setSideCharacters(normalizeNpcProfiles(c.sideCharacters, MAX_SIDE_CHARACTERS));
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
  /** Keep a legacy DRAWABLE avatar as-is; a freshly typed URL is a BASE64 image. */
  const avatarType = !avatarValue
    ? "INITIALS"
    : pickedBase64 || typedUrl
      ? "BASE64"
      : initialCard?.avatarType === "DRAWABLE"
        ? "DRAWABLE"
        : "BASE64";
  /** Web `handleImagePick`: pick → downscale → BASE64 data URL on the card. */
  const handlePickCardAvatar = async () => {
    if (pickingAvatar) return;
    setPickingAvatar(true);
    try {
      const res = await pickCardAvatar();
      if (res.status === "ok") {
        setAvatarUrl("");
        setSavedImage(res.dataUrl);
        setPickedBase64(true);
        setError(null);
      } else if (res.status !== "cancelled") {
        setError(res.message);
      }
    } finally {
      setPickingAvatar(false);
    }
  };

  /** Web NPC row file input: pick → 128px JPEG → `sideCharacterAvatars[key]`. */
  const handlePickNpcAvatar = async (npcName: string) => {
    const key = sideCharacterAvatarKey(npcName);
    if (!key || pickingNpcKey) return;
    setPickingNpcKey(key);
    try {
      const res = await pickNpcAvatar();
      if (res.status === "ok") {
        setSideCharacterAvatars((prev) => ({ ...prev, [key]: res.dataUrl }));
        setError(null);
      } else if (res.status !== "cancelled") {
        setError(res.message);
      }
    } finally {
      setPickingNpcKey(null);
    }
  };

  /** Web CardEditorModal `handleSaveNpc`: same clamps, same duplicate-name rule. */
  const handleSaveNpc = () => {
    const cleanName = npcDraft.name.trim();
    if (!cleanName) return;
    const profile: NpcProfile = {
      name: cleanName.slice(0, 36),
      role: npcDraft.role.trim().slice(0, 60),
      personality: npcDraft.personality.trim().slice(0, 140),
      appearance: npcDraft.appearance.trim().slice(0, 100),
    };
    const normalized = normalizeNpcProfiles([profile], 1);
    if (normalized.length === 0) {
      setError("Enter a valid character name (avoid list labels like One or Narrator).");
      return;
    }
    const cleanProfile = normalized[0];
    const matchKey = (editingNpcName ?? cleanProfile.name).toLowerCase();
    const exists = sideCharacters.some((c) => c.name.toLowerCase() === matchKey);
    setSideCharacters((prev) =>
      exists
        ? prev.map((c) => (c.name.toLowerCase() === matchKey ? cleanProfile : c))
        : [...prev, cleanProfile].slice(0, MAX_SIDE_CHARACTERS)
    );
    setShowNpcForm(false);
    setEditingNpcName(null);
    setNpcDraft(EMPTY_NPC_DRAFT);
    setError(null);
  };

  /** Web removes an NPC row immediately (no confirmation dialog). */
  const removeNpc = (npcName: string) => {
    setSideCharacters((prev) => prev.filter((c) => c.name !== npcName));
    if (editingNpcName === npcName) {
      setShowNpcForm(false);
      setEditingNpcName(null);
      setNpcDraft(EMPTY_NPC_DRAFT);
    }
  };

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
          cardType,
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
          avatarType,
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
            style={st.scroll}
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

            {/* Card type — same two web cardType values; web's editor has no control for this. */}
            <View style={st.typeSection}>
              <Text style={st.typeLabel}>Card type</Text>
              <SegmentedControl<CardType>
                accent
                value={cardType}
                options={[
                  { value: "CHARACTER", label: "Character" },
                  { value: "SCENARIO", label: "Scenario" },
                ]}
                onChange={setCardType}
              />
              <Text style={st.hint}>
                {cardType === "SCENARIO"
                  ? "Scenario cards title the prompt \"Scenario\"; the same fields are used."
                  : "Character cards title the prompt \"Character\"; the same fields are used."}
              </Text>
            </View>

            <View style={st.avatarSection}>
              <View style={st.avatarRing}>
                <Avatar
                  character={{
                    name: name.trim() || "New",
                    avatarType,
                    avatarValue,
                    avatarColorHex: colorHex,
                  }}
                  size="xl"
                />
              </View>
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

            <View style={st.avatarGroup}>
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
              <View style={st.avatarActions}>
                <Button
                  title={pickingAvatar ? "Choosing…" : "Choose photo"}
                  kind="secondary"
                  busy={pickingAvatar}
                  onPress={() => void handlePickCardAvatar()}
                  testID="character-editor-avatar-pick"
                />
                {savedImage && avatarUrl.trim() !== savedImage ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove avatar image"
                    hitSlop={8}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setAvatarUrl("");
                      setSavedImage("");
                      setPickedBase64(false);
                    }}
                    style={st.removeBtn}
                  >
                    <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    <Text style={st.removeImage}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <Input
              label="Name *"
              value={name}
              onChangeText={setName}
              placeholder="Character & story title…"
              maxLength={120}
              testID="character-editor-name"
            />

            <EditorSection
              title="Core"
              open={openSections.core}
              onToggle={() => toggleSection("core")}
            >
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

            </EditorSection>

            <EditorSection
              title="Roleplay"
              open={openSections.roleplay}
              onToggle={() => toggleSection("roleplay")}
            >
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

            {/* Optional side characters — web CardEditorModal NPC section */}
            <View style={st.npcCard}>
              <View style={st.npcHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.npcTitle}>
                    {`Side characters (${sideCharacters.length}/${MAX_SIDE_CHARACTERS})`}
                  </Text>
                  <Text style={st.hint}>
                    Optional · auto-loaded into every new chat with distinct voices
                  </Text>
                </View>
              </View>

              {sideCharacters.length === 0 && !showNpcForm ? (
                <Text style={[st.hint, st.npcEmpty]}>
                  No side characters yet. Add roommates, rivals, or friends here — or mention
                  them in the AI Draft prompt above.
                </Text>
              ) : (
                sideCharacters.map((npc) => {
                  const npcKey = sideCharacterAvatarKey(npc.name);
                  const npcAvatar = getSideCharacterAvatar(sideCharacterAvatars, npc.name);
                  return (
                  <View key={npc.name} style={st.npcRow}>
                    <Pressable
                      testID={`character-editor-npc-avatar-${npc.name}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Upload avatar for ${npc.name}`}
                      accessibilityState={{ busy: pickingNpcKey === npcKey }}
                      hitSlop={6}
                      onPress={() => void handlePickNpcAvatar(npc.name)}
                      style={st.npcAvatar}
                    >
                      {npcAvatar ? (
                        <Image
                          source={{ uri: npcAvatar }}
                          alt={npc.name}
                          accessibilityLabel={npc.name}
                          style={st.npcAvatarImg}
                        />
                      ) : (
                        <Text style={st.npcAvatarText}>
                          {npc.name.trim().slice(0, 2).toUpperCase()}
                        </Text>
                      )}
                    </Pressable>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={st.npcName} numberOfLines={1}>
                        {npc.name}
                      </Text>
                      {npc.role ? (
                        <Text style={st.npcRole} numberOfLines={1}>
                          {npc.role}
                        </Text>
                      ) : null}
                      {npc.personality ? (
                        <Text style={st.npcPersonality}>{npc.personality}</Text>
                      ) : null}
                      {npc.appearance ? (
                        <Text style={st.hint}>{`Look: ${npc.appearance}`}</Text>
                      ) : null}
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <Pressable
                        testID={`character-editor-npc-edit-${npc.name}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${npc.name}`}
                        hitSlop={6}
                        onPress={() => {
                          setEditingNpcName(npc.name);
                          setNpcDraft(npc);
                          setShowNpcForm(true);
                        }}
                        style={st.npcIconBtn}
                      >
                        <Ionicons name="pencil-outline" size={17} color={colors.alabaster200} />
                      </Pressable>
                      <Pressable
                        testID={`character-editor-npc-remove-${npc.name}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${npc.name}`}
                        hitSlop={6}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          removeNpc(npc.name);
                        }}
                        style={st.npcIconBtn}
                      >
                        <Ionicons name="trash-outline" size={17} color={colors.danger} />
                      </Pressable>
                    </View>
                  </View>
                  );
                })
              )}

              {showNpcForm ? (
                <View style={st.npcForm}>
                  <Input
                    value={npcDraft.name}
                    onChangeText={(v) => setNpcDraft((d) => ({ ...d, name: v }))}
                    placeholder="Name (e.g. Bella)…"
                    maxLength={36}
                    testID="character-editor-npc-name"
                  />
                  <Input
                    value={npcDraft.role}
                    onChangeText={(v) => setNpcDraft((d) => ({ ...d, role: v }))}
                    placeholder="Role (e.g. roommate, rival)…"
                    maxLength={60}
                    testID="character-editor-npc-role"
                  />
                  <Input
                    value={npcDraft.personality}
                    onChangeText={(v) => setNpcDraft((d) => ({ ...d, personality: v }))}
                    placeholder="Distinct personality & voice (e.g. blunt, dry deadpan, flirty)…"
                    maxLength={140}
                    testID="character-editor-npc-personality"
                  />
                  <Input
                    value={npcDraft.appearance}
                    onChangeText={(v) => setNpcDraft((d) => ({ ...d, appearance: v }))}
                    placeholder="Appearance (optional)…"
                    maxLength={100}
                    testID="character-editor-npc-appearance"
                  />
                  <View style={st.npcFormActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Cancel side character"
                      hitSlop={6}
                      onPress={() => {
                        setShowNpcForm(false);
                        setEditingNpcName(null);
                        setNpcDraft(EMPTY_NPC_DRAFT);
                      }}
                      style={st.npcCancelBtn}
                    >
                      <Text style={st.npcCancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      testID="character-editor-npc-save"
                      accessibilityRole="button"
                      accessibilityLabel={editingNpcName ? "Update" : "Add character"}
                      accessibilityState={{ disabled: !npcDraft.name.trim() }}
                      disabled={!npcDraft.name.trim()}
                      onPress={handleSaveNpc}
                      style={[
                        st.npcSaveBtn,
                        !npcDraft.name.trim() && { opacity: 0.5 },
                      ]}
                    >
                      <Text style={st.npcSaveText}>
                        {editingNpcName ? "Update" : "Add character"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {sideCharacters.length < MAX_SIDE_CHARACTERS && !showNpcForm ? (
                <Pressable
                  testID="character-editor-npc-add"
                  accessibilityRole="button"
                  accessibilityLabel="Add side character"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setEditingNpcName(null);
                    setNpcDraft(EMPTY_NPC_DRAFT);
                    setShowNpcForm(true);
                  }}
                  style={st.npcAddRow}
                >
                  <Ionicons name="add" size={16} color={colors.alabaster300} />
                  <Text style={st.npcAddRowText}>Add character</Text>
                </Pressable>
              ) : null}
            </View>
            </EditorSection>

            <EditorSection
              title="Advanced"
              open={openSections.advanced}
              onToggle={() => toggleSection("advanced")}
            >
              <Input
                label="System prompt / custom card rules"
                value={customRules}
                onChangeText={setCustomRules}
                placeholder="Optional formatting or lore constraints…"
                multiline
                maxLength={6000}
                style={st.multiline}
              />
            </EditorSection>
          </ScrollView>
          <View style={st.footer}>
            <Button
              title={busy ? "Saving…" : initialCard ? "Save changes" : "Save card"}
              kind="primary"
              busy={busy}
              disabled={!name.trim() || busy}
              testID="character-editor-save"
              onPress={() => void handleSave()}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SectionChevron({ open }: { open: boolean }) {
  const rotation = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    rotation.value = withTiming(open ? 1 : 0, {
      duration: motion.timingFast,
      easing: Easing.out(Easing.quad),
    });
  }, [open, rotation]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value * 180}deg` }],
  }));
  return (
    <Animated.View style={style}>
      <Ionicons name="chevron-down" size={16} color={colors.alabaster400} />
    </Animated.View>
  );
}

/** Collapsible group; children stay mounted (hidden via layout) so inputs keep focus state. */
function EditorSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={st.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title} section`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={st.sectionHead}
      >
        <Text style={[st.sectionTitle, open && st.sectionTitleOpen]}>{title}</Text>
        <SectionChevron open={open} />
      </Pressable>
      <View style={[st.sectionBody, !open && { display: "none" }]}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  scroll: { flexShrink: 1 },
  footer: {
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    backgroundColor: colors.obsidian800,
  },
  section: {
    backgroundColor: colors.obsidian850,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    overflow: "hidden",
  },
  sectionHead: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sectionTitle: {
    color: colors.alabaster400,
    fontFamily: typography.sansMedium,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  sectionTitleOpen: { color: colors.accentTint },
  sectionBody: {
    gap: spacing.lg,
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 2,
  },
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
  typeSection: {
    gap: spacing.sm,
  },
  typeLabel: {
    color: colors.alabaster300,
    fontFamily: typography.sansMedium,
    fontSize: 12,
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
  avatarRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.obsidian850,
    borderWidth: 2,
    borderColor: colors.hairlineStrong,
  },
  avatarGroup: {
    gap: spacing.md,
    backgroundColor: colors.obsidian850,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    padding: spacing.md,
  },
  removeBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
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
    fontFamily: typography.sansSemiBold,
    fontSize: 13,
  },
  avatarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  npcAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: colors.obsidian600,
  },
  npcAvatarImg: {
    width: 40,
    height: 40,
  },
  npcAvatarText: {
    color: colors.alabaster200,
    fontFamily: typography.sansSemiBold,
    fontSize: 13,
  },
  npcAddRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radii.input,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.obsidian500,
    marginTop: 4,
  },
  npcAddRowText: {
    color: colors.alabaster300,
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
  npcCard: {
    backgroundColor: colors.obsidian800,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
  },
  npcHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  npcTitle: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 13.5,
  },
  npcEmpty: {
    fontStyle: "italic",
    paddingVertical: spacing.xs,
  },
  npcRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    paddingTop: spacing.sm,
  },
  npcName: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 13,
  },
  npcRole: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 11.5,
  },
  npcPersonality: {
    color: colors.alabaster200,
    fontFamily: typography.sans,
    fontSize: 12.5,
    lineHeight: 17,
  },
  npcIconBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.full,
  },
  npcForm: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  npcFormActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  npcCancelBtn: {
    minHeight: 32,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
  },
  npcCancelText: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12.5,
  },
  npcSaveBtn: {
    minHeight: 32,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  npcSaveText: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 12.5,
  },
});
