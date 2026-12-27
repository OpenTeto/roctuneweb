"use client";

import React, { useState } from "react";
import { ImagePlus, Loader2, Pencil, PenLine, Trash2, Users } from "lucide-react";
import {
  CardType,
  CharacterCard,
  CharacterCardInput,
} from "@/lib/appwrite/schema";
import { normalizeNpcProfiles, NpcProfile } from "@/lib/llm/config";
import {
  getSpeakerColorTheme,
  getSpeakerInitials,
} from "@/lib/chat/speakerColors";
import {
  getSideCharacterAvatar,
  normalizeSideCharacterAvatarKey,
  resizeNpcAvatarToBase64,
  SideCharacterAvatarMap,
} from "@/lib/chat/npcAvatars";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import { reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import {
  APPLE_AVATAR_SWATCHES,
  AvatarBadge,
  resolveAvatarColorHex,
} from "@/components/AvatarBadge";

interface CardEditorModalProps {
  initialCard?: CharacterCard | null;
  initialDraft?: Partial<CharacterCardInput> | null;
  onClose: () => void;
  onSave: (input: CharacterCardInput, existingId?: string) => Promise<void>;
}

async function resizeImageToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 256;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not available"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Could not decode image"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export function CardEditorModal({
  initialCard,
  initialDraft,
  onClose,
  onSave,
}: CardEditorModalProps) {
  const [cardType] = useState<CardType>(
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
  const [sideCharacters, setSideCharacters] = useState<NpcProfile[]>(
    normalizeNpcProfiles(
      initialCard?.sideCharacters ?? initialDraft?.sideCharacters ?? [],
      6
    )
  );
  const [sideCharacterAvatars, setSideCharacterAvatars] =
    useState<SideCharacterAvatarMap>(
      initialCard?.sideCharacterAvatars ??
        initialDraft?.sideCharacterAvatars ??
        {}
    );
  const [showNpcForm, setShowNpcForm] = useState(false);
  const [editingNpcName, setEditingNpcName] = useState<string | null>(null);
  const [npcDraft, setNpcDraft] = useState<NpcProfile>({
    name: "",
    role: "",
    personality: "",
    appearance: "",
  });
  const [tagsRaw, setTagsRaw] = useState(
    (initialCard?.tags ?? initialDraft?.tags ?? []).join(", ")
  );
  const [avatarType, setAvatarType] = useState<"INITIALS" | "BASE64" | "DRAWABLE">(
    initialCard?.avatarType ?? "INITIALS"
  );
  const [avatarValue, setAvatarValue] = useState(initialCard?.avatarValue ?? "");
  const [avatarColorHex, setAvatarColorHex] = useState(
    resolveAvatarColorHex(
      initialCard?.avatarColorHex,
      initialCard?.name ?? initialDraft?.name ?? "New"
    )
  );

  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToBase64(file);
      if (dataUrl.length > 340000) {
        setError("Image is too large after compression. Try a smaller image.");
        return;
      }
      setAvatarType("BASE64");
      setAvatarValue(dataUrl);
      setError(null);
    } catch (err) {
      setError(reportClientError("NOR-204", err));
    }
  };

  const handleAiGenerate = async () => {
    if (!aiIdea.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardType, idea: aiIdea.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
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
          setSideCharacters(normalizeNpcProfiles(c.sideCharacters, 6));
        }
        if (!initialCard && c.name) {
          setAvatarColorHex(resolveAvatarColorHex(undefined, c.name));
        }
      }
    } catch (err) {
      setError(reportClientError("NOR-302", err));
    } finally {
      setGenerating(false);
    }
  };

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
    const exists = sideCharacters.some(
      (c) => c.name.toLowerCase() === matchKey
    );
    setSideCharacters((prev) =>
      exists
        ? prev.map((c) => (c.name.toLowerCase() === matchKey ? cleanProfile : c))
        : [...prev, cleanProfile].slice(0, 6)
    );
    setShowNpcForm(false);
    setEditingNpcName(null);
    setNpcDraft({ name: "", role: "", personality: "", appearance: "" });
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const tags = tagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);

      await onSave(
        {
          cardType,
          name: name.trim(),
          tagline: tagline.trim(),
          personality: personality.trim(),
          backstory: backstory.trim(),
          appearance: appearance.trim(),
          scenario: scenario.trim(),
          firstMessage: firstMessage.trim(),
          exampleDialogues: exampleDialogues.trim(),
          tags,
          customRules: customRules.trim(),
          sideCharacters: normalizeNpcProfiles(sideCharacters, 6),
          sideCharacterAvatars,
          avatarType,
          avatarValue: avatarType === "BASE64" ? avatarValue : initialCard?.avatarValue ?? "",
          avatarColorHex,
        },
        initialCard?.id
      );
      onClose();
    } catch (err) {
      setError(reportClientError("NOR-203", err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-editor-title"
      className="ios-backdrop-in fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="ios-sheet-in w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[24px] border border-white/[0.08] bg-[#1C1C1E] shadow-2xl overflow-hidden">
        {/* Classic iOS Sheet Nav Header */}
        <div className="px-5 h-14 border-b border-[#38383A]/70 bg-[#1C1C1E]/95 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-[15px] font-normal text-[#0A84FF] hover:text-[#409CFF] transition-colors shrink-0"
          >
            Cancel
          </button>

          <h3
            id="card-editor-title"
            className="text-[16px] font-semibold text-white truncate text-center"
          >
            {initialCard ? `Edit ${initialCard.name}` : "New character & story"}
          </h3>

          <button
            type="submit"
            form="card-editor-form"
            disabled={saving}
            className="text-[15px] font-semibold text-[#0A84FF] hover:text-[#409CFF] transition-colors disabled:opacity-40 shrink-0 flex items-center gap-1.5"
          >
            {saving && (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
            )}
            <span>Save</span>
          </button>
        </div>

        <form
          id="card-editor-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-5 bg-black/40"
        >
          <div aria-live="polite">
            {error && (
              <div className="rounded-[12px] bg-[#FF453A]/15 px-4 py-2.5 text-[13px] text-[#FF453A]">
                <ErrorNoticeText message={error} />
              </div>
            )}
          </div>

          {/* Inline AI Draft Helper */}
          <div className="rounded-[16px] bg-[#1C1C1E] p-4 space-y-2.5">
            <label
              htmlFor="modal-ai-idea"
              className="flex items-center gap-2 text-[13px] font-medium text-[#0A84FF]"
            >
              <PenLine className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Draft fields from a short prompt</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="modal-ai-idea"
                type="text"
                value={aiIdea}
                onChange={(e) => setAiIdea(e.target.value)}
                placeholder="e.g. Night-shift diner cook who quietly runs an underground courier drop…"
                className="flex-1 min-w-0 h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
              <button
                type="button"
                onClick={handleAiGenerate}
                disabled={generating || !aiIdea.trim()}
                className="ios-press h-10 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-semibold text-[#0A84FF] flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                {generating && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A84FF]" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{generating ? "Generating…" : "Draft with AI"}</span>
              </button>
            </div>
          </div>

          {/* Name */}
          <div className="rounded-[16px] bg-[#1C1C1E] p-4 space-y-4">
            <div>
              <label
                htmlFor="card-name"
                className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
              >
                Name *
              </label>
              <input
                id="card-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Character & story title…"
                className="w-full h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
            </div>

            {/* Avatar controls */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <AvatarBadge
                character={{
                  name: name || "New",
                  avatarType,
                  avatarValue,
                  avatarColorHex,
                }}
                size="lg"
              />

              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[200px]">
                <label
                  htmlFor="card-avatar-file"
                  className="ios-press cursor-pointer inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-medium text-white"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#0A84FF]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Upload avatar</span>
                  <input
                    id="card-avatar-file"
                    type="file"
                    accept="image/*"
                    onChange={handleImagePick}
                    className="hidden"
                  />
                </label>

                {avatarType === "BASE64" && avatarValue && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarType("INITIALS");
                      setAvatarValue("");
                    }}
                    className="text-[13px] font-medium text-[#FF453A] hover:opacity-80"
                  >
                    Remove image
                  </button>
                )}

                <div className="w-full flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[12px] text-[#8E8E93] mr-1">Color:</span>
                  {APPLE_AVATAR_SWATCHES.map((swatch) => {
                    const active =
                      resolveAvatarColorHex(avatarColorHex, name || "New") ===
                      swatch.hex;
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setAvatarColorHex(swatch.hex)}
                        style={{ background: swatch.gradient }}
                        title={swatch.label}
                        aria-label={`Color ${swatch.label}`}
                        className={`ios-press w-6 h-6 rounded-full ${
                          active
                            ? "ring-2 ring-white ring-offset-2 ring-offset-[#1C1C1E] scale-110"
                            : "opacity-80 hover:opacity-100"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="card-tagline"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Tagline
                </label>
                <input
                  id="card-tagline"
                  type="text"
                  maxLength={280}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Short one-line hook…"
                  className="w-full h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
              <div>
                <label
                  htmlFor="card-tags"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Tags (comma-separated)
                </label>
                <input
                  id="card-tags"
                  type="text"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="modern, noir, slice-of-life…"
                  className="w-full h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
            </div>
          </div>

          <div className="rounded-[16px] bg-[#1C1C1E] p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="card-personality"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Personality
                </label>
                <textarea
                  id="card-personality"
                  rows={4}
                  value={personality}
                  onChange={(e) => setPersonality(e.target.value)}
                  placeholder="Traits, speech patterns, flaws, habits…"
                  className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
              <div>
                <label
                  htmlFor="card-appearance"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Appearance
                </label>
                <textarea
                  id="card-appearance"
                  rows={4}
                  value={appearance}
                  onChange={(e) => setAppearance(e.target.value)}
                  placeholder="Visual details, clothes, posture…"
                  className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="card-backstory"
                className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
              >
                Backstory
              </label>
              <textarea
                id="card-backstory"
                rows={3}
                value={backstory}
                onChange={(e) => setBackstory(e.target.value)}
                placeholder="Background history and motivations…"
                className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
            </div>

            <div>
              <label
                htmlFor="card-scenario"
                className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
              >
                Scenario / Opening context (supports {"{{user}}"} &amp; {"{{char}}"})
              </label>
              <textarea
                id="card-scenario"
                rows={3}
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                placeholder="Where the scene starts and what is happening…"
                className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
            </div>

            <div>
              <label
                htmlFor="card-first-message"
                className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
              >
                First greeting message
              </label>
              <textarea
                id="card-first-message"
                rows={4}
                value={firstMessage}
                onChange={(e) => setFirstMessage(e.target.value)}
                placeholder="Opening line sent when starting a new chat…"
                className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="card-example-dialogues"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Example dialogues
                </label>
                <textarea
                  id="card-example-dialogues"
                  rows={3}
                  value={exampleDialogues}
                  onChange={(e) => setExampleDialogues(e.target.value)}
                  placeholder="{{user}}: …"
                  className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white font-mono placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
              <div>
                <label
                  htmlFor="card-custom-rules"
                  className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
                >
                  Custom card rules
                </label>
                <textarea
                  id="card-custom-rules"
                  rows={3}
                  value={customRules}
                  onChange={(e) => setCustomRules(e.target.value)}
                  placeholder="Optional formatting or lore constraints…"
                  className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
            </div>
          </div>

          {/* Optional Side Characters */}
          <div className="rounded-[16px] bg-[#1C1C1E] overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/[0.06]">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#C8DCFF] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-white">
                    Side characters ({sideCharacters.length}/6)
                  </div>
                  <div className="text-[11.5px] text-[#8E8E93]">
                    Optional · auto-loaded into every new chat with distinct voices
                  </div>
                </div>
              </div>
              {sideCharacters.length < 6 && (
                <button
                  type="button"
                  onClick={() => {
                    if (showNpcForm && !editingNpcName) {
                      setShowNpcForm(false);
                    } else {
                      setEditingNpcName(null);
                      setNpcDraft({ name: "", role: "", personality: "", appearance: "" });
                      setShowNpcForm(true);
                    }
                  }}
                  className="ios-press text-[13px] font-semibold text-[#0A84FF] hover:text-[#409CFF] shrink-0"
                >
                  {showNpcForm && !editingNpcName ? "Cancel" : "Add"}
                </button>
              )}
            </div>

            {sideCharacters.length === 0 && !showNpcForm ? (
              <p className="px-4 py-3 text-[12.5px] text-[#636366] italic">
                No side characters yet. Add roommates, rivals, or friends here — or mention them in the AI Draft prompt above.
              </p>
            ) : (
              <ul className="divide-y divide-[#38383A]/50">
                {sideCharacters.map((npc) => {
                  const theme = getSpeakerColorTheme(npc.name, avatarColorHex);
                  const npcKey = normalizeSideCharacterAvatarKey(npc.name);
                  const npcImg = getSideCharacterAvatar(
                    sideCharacterAvatars,
                    npc.name
                  );
                  return (
                    <li
                      key={npc.name}
                      className="px-4 py-3 flex items-start gap-3 text-[13px]"
                    >
                      <label
                        className="relative cursor-pointer shrink-0 mt-0.5 group/av"
                        title={`Upload photo for ${npc.name}`}
                      >
                        {npcImg ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={npcImg}
                            alt={npc.name}
                            className="w-8 h-8 rounded-full object-cover ring-1 ring-white/[0.12] group-hover/av:opacity-80 transition-opacity"
                          />
                        ) : (
                          <div
                            style={{ background: theme.avatarGradient }}
                            className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center select-none group-hover/av:opacity-80 transition-opacity"
                            aria-hidden="true"
                          >
                            {getSpeakerInitials(npc.name)}
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          aria-label={`Upload avatar for ${npc.name}`}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            try {
                              const dataUrl = await resizeNpcAvatarToBase64(file);
                              setSideCharacterAvatars((prev) => ({
                                ...prev,
                                [npcKey]: dataUrl,
                              }));
                            } catch {
                              setError("Could not decode image.");
                            }
                          }}
                        />
                      </label>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="font-semibold truncate" style={{ color: theme.nameHex }}>
                            {npc.name}
                          </span>
                          {npc.role && (
                            <span className="text-[11.5px] text-[#8E8E93] truncate">
                              {npc.role}
                            </span>
                          )}
                        </div>
                        {npc.personality && (
                          <p className="text-[12.5px] text-[#EBEBF5]/90 leading-snug break-words">
                            {npc.personality}
                          </p>
                        )}
                        {npc.appearance && (
                          <p className="text-[11.5px] text-[#8E8E93] leading-snug break-words">
                            Look: {npc.appearance}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNpcName(npc.name);
                            setNpcDraft(npc);
                            setShowNpcForm(true);
                          }}
                          className="ios-press text-[#8E8E93] hover:text-white p-1.5 rounded-full hover:bg-white/[0.06]"
                          aria-label={`Edit ${npc.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSideCharacters((prev) =>
                              prev.filter((c) => c.name !== npc.name)
                            )
                          }
                          className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-1.5 rounded-full hover:bg-[#FF453A]/10"
                          aria-label={`Remove ${npc.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {showNpcForm && (
              <div className="border-t border-[#38383A]/50 p-4 space-y-2.5 bg-black/20">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={36}
                    value={npcDraft.name}
                    onChange={(e) =>
                      setNpcDraft((d) => ({ ...d, name: e.target.value }))
                    }
                    placeholder="Name (e.g. Bella)…"
                    className="h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                  />
                  <input
                    type="text"
                    maxLength={60}
                    value={npcDraft.role}
                    onChange={(e) =>
                      setNpcDraft((d) => ({ ...d, role: e.target.value }))
                    }
                    placeholder="Role (e.g. roommate, rival)…"
                    className="h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                  />
                </div>
                <input
                  type="text"
                  maxLength={140}
                  value={npcDraft.personality}
                  onChange={(e) =>
                    setNpcDraft((d) => ({ ...d, personality: e.target.value }))
                  }
                  placeholder="Distinct personality & voice (e.g. blunt, dry deadpan, flirty)…"
                  className="w-full h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
                <input
                  type="text"
                  maxLength={100}
                  value={npcDraft.appearance}
                  onChange={(e) =>
                    setNpcDraft((d) => ({ ...d, appearance: e.target.value }))
                  }
                  placeholder="Appearance (optional)…"
                  className="w-full h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNpcForm(false);
                      setEditingNpcName(null);
                    }}
                    className="ios-press h-8 px-3 rounded-full text-[12.5px] text-[#8E8E93] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNpc}
                    disabled={!npcDraft.name.trim()}
                    className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12.5px] font-semibold disabled:opacity-50"
                  >
                    {editingNpcName ? "Update" : "Add character"}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="ios-press h-10 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-medium text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="ios-press h-10 px-5 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              {saving && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{initialCard ? "Save changes" : "Save card"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
