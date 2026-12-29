import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useApp } from "../state/AppContext";
import { Card, ErrorNotice, Input, Screen, ScreenHeader } from "../ui";
import { fetchWithAppwriteAuth } from "../lib/appwrite/client";
import { deletePersona, savePersona, type UserPersona } from "../lib/schema";
import { colors, radii, spacing, typography } from "../theme/tokens";

/**
 * Personas tab — port of web `PersonasView.tsx`.
 * Same form fields (AI draft idea, name, description), same list anatomy
 * (name + active marker + description, Set active / Selected pill, edit and
 * delete icon buttons) and the same delete confirmation copy.
 */
export function PersonasScreen() {
  const a = useApp();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const activePersonaId = a.settings?.activePersonaId ?? "";

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setAiIdea("");
    setGenError(null);
  };

  const handleAiDraft = async () => {
    const clean = aiIdea.trim();
    if (!clean || generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate-persona", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: clean }),
      });
      const data = (await res.json()) as {
        error?: string;
        persona?: { name?: string; description?: string };
      };
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      if (data?.persona) {
        setName(data.persona.name || "");
        setDescription(data.persona.description || "");
        setAiIdea("");
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!name.trim() || !a.user || saving) return;
    setSaving(true);
    try {
      const id = await savePersona(
        a.user.uid,
        { name: name.trim(), description: description.trim() },
        editingId ?? undefined
      );
      if (!activePersonaId) {
        await a.updateSettings({ activePersonaId: id });
      }
      resetForm();
    } catch (err) {
      Alert.alert("Could not save persona", err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (p: UserPersona) => {
    Alert.alert(
      `Delete "${p.name}"?`,
      "This persona will be permanently removed from your account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            void deletePersona(a.user?.uid ?? "", p.id);
          },
        },
      ]
    );
  };

  return (
    <Screen>
      <ScreenHeader
        title="Personas"
        subtitle="Controls how {{user}} is injected into roleplay prompts and greetings"
      />

      {/* Create / edit form */}
      <Card style={{ gap: spacing.md }}>
        <View style={st.formHead}>
          <Text style={st.formTitle}>{editingId ? "Edit persona" : "Create persona"}</Text>
          {editingId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel edit"
              hitSlop={8}
              onPress={resetForm}
            >
              <Text style={st.linkText}>Cancel edit</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={st.aiRow}>
          <Ionicons name="sparkles-outline" size={16} color={colors.accent} style={st.aiIcon} />
          <TextInput
            accessibilityLabel="Describe a persona idea to auto-fill with AI"
            value={aiIdea}
            onChangeText={setAiIdea}
            placeholder="Describe a persona idea to auto-fill with AI…"
            placeholderTextColor={colors.alabaster400}
            style={st.aiInput}
            maxLength={300}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Draft with AI"
            disabled={generating || !aiIdea.trim()}
            onPress={() => void handleAiDraft()}
            style={[st.aiBtn, (generating || !aiIdea.trim()) && { opacity: 0.5 }]}
          >
            <Text style={st.aiBtnText}>{generating ? "Drafting…" : "Draft with AI"}</Text>
          </Pressable>
        </View>
        {genError ? <ErrorNotice message={genError} /> : null}

        <Input
          label="Persona name *"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Alex…"
          maxLength={80}
        />
        <Input
          label="Description (appearance, background, role in scene)"
          value={description}
          onChangeText={setDescription}
          placeholder="Describe who you are in the roleplay…"
          multiline
          numberOfLines={6}
          maxLength={3000}
          style={{ minHeight: 120, textAlignVertical: "top", paddingTop: 12 }}
        />
        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editingId ? "Update persona" : "Save persona"}
            disabled={saving || !name.trim()}
            onPress={() => void handleSubmit()}
            style={[st.submitBtn, (saving || !name.trim()) && { opacity: 0.5 }]}
          >
            <Ionicons name={editingId ? "checkmark" : "add"} size={15} color={colors.white} />
            <Text style={st.submitText}>{editingId ? "Update persona" : "Save persona"}</Text>
          </Pressable>
        </View>
      </Card>

      {/* List */}
      {a.personas.length === 0 ? (
        <Card>
          <Text style={st.emptyText}>
            No personas saved yet. Default name &ldquo;User&rdquo; is used until you create one.
          </Text>
        </Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {a.personas.map((p, idx) => {
            const isActive = p.id === activePersonaId;
            return (
              <View
                key={p.id}
                style={[
                  st.row,
                  isActive && { backgroundColor: "rgba(44,44,46,0.7)" },
                  idx === 0 && { borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card },
                  idx === a.personas.length - 1 && {
                    borderBottomLeftRadius: radii.card,
                    borderBottomRightRadius: radii.card,
                    borderBottomWidth: 0,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={st.rowName}>{p.name}</Text>
                    {isActive ? <Text style={st.activeTag}>active</Text> : null}
                  </View>
                  <Text style={st.rowDesc}>
                    {p.description || "No description provided"}
                  </Text>
                </View>
                <View style={st.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isActive ? "Selected" : `Set ${p.name} active`}
                    hitSlop={6}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      void a.updateSettings({ activePersonaId: isActive ? "" : p.id });
                    }}
                    style={[
                      st.activeBtn,
                      isActive ? st.activeBtnOn : st.activeBtnOff,
                    ]}
                  >
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={isActive ? colors.accent : colors.white}
                    />
                    <Text style={[st.activeBtnText, isActive && { color: colors.accent }]}>
                      {isActive ? "Selected" : "Set active"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${p.name}`}
                    hitSlop={8}
                    onPress={() => {
                      setEditingId(p.id);
                      setName(p.name);
                      setDescription(p.description);
                    }}
                    style={st.iconBtn}
                  >
                    <Ionicons name="create-outline" size={18} color={colors.alabaster400} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${p.name}`}
                    hitSlop={8}
                    onPress={() => confirmDelete(p)}
                    style={st.iconBtn}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.alabaster400} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  formHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  formTitle: { color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 15 },
  linkText: { color: colors.accent, fontFamily: typography.sansMedium, fontSize: 13 },
  aiRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.obsidian700,
    borderRadius: 14,
    padding: 6,
  },
  aiIcon: { marginLeft: 8 },
  aiInput: {
    flex: 1,
    minHeight: 34,
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 13,
    paddingVertical: 4,
  },
  aiBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: "rgba(10,132,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  aiBtnText: { color: colors.accent, fontFamily: typography.sansSemiBold, fontSize: 12 },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  submitText: { color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 13 },
  emptyText: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    textAlign: "center",
  },
  row: {
    padding: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(56,56,58,0.6)",
  },
  rowName: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 15 },
  activeTag: { color: colors.accent, fontFamily: typography.sansSemiBold, fontSize: 11 },
  rowDesc: {
    color: colors.alabaster300,
    fontFamily: typography.sans,
    fontSize: 13,
    lineHeight: 20,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  activeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
  },
  activeBtnOn: { backgroundColor: "rgba(10,132,255,0.2)" },
  activeBtnOff: { backgroundColor: colors.obsidian700 },
  activeBtnText: { fontFamily: typography.sansSemiBold, fontSize: 12, color: colors.white },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
  },
});
