"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Edit3,
  Loader2,
  MessageSquarePlus,
  PenLine,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  CharacterCard,
  CharacterCardInput,
} from "@/lib/appwrite/schema";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import { reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import {
  APPLE_AVATAR_SWATCHES,
  AvatarBadge,
  resolveAvatarColorHex,
} from "@/components/AvatarBadge";
import {
  getSpeakerColorTheme,
  getSpeakerInitials,
} from "@/lib/chat/speakerColors";
import { getSideCharacterAvatar } from "@/lib/chat/npcAvatars";
import { CardEditorModal } from "@/components/CardEditorModal";
import { IosConfirmDialog } from "@/components/IosConfirmDialog";

interface StudioViewProps {
  characters: CharacterCard[];
  initialSelectedId?: string | null;
  onSaveCard: (input: CharacterCardInput, existingId?: string) => Promise<string>;
  onDeleteCard: (id: string) => Promise<void>;
  onStartChat: (character: CharacterCard) => Promise<void>;
}

export function StudioView({
  characters,
  initialSelectedId,
  onSaveCard,
  onDeleteCard,
  onStartChat,
}: StudioViewProps) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [quickIdea, setQuickIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CharacterCard | null>(null);
  const [draftCard, setDraftCard] = useState<Partial<CharacterCardInput> | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CharacterCard | null>(null);
  const [deletingCard, setDeletingCard] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const colorPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      setSearch("");
    }
  }, [initialSelectedId]);

  useEffect(() => {
    setColorPickerOpen(false);
  }, [selectedId]);

  useEffect(() => {
    if (!colorPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        colorPickerRef.current &&
        !colorPickerRef.current.contains(e.target as Node)
      ) {
        setColorPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColorPickerOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [colorPickerOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return characters.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [characters, search]);

  const activeCard = useMemo(() => {
    if (filtered.length === 0) return null;
    if (selectedId) {
      const hit = filtered.find((c) => c.id === selectedId);
      if (hit) return hit;
    }
    return filtered[0];
  }, [filtered, selectedId]);

  const handleQuickGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickIdea.trim()) return;
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardType: "CHARACTER", idea: quickIdea.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setEditingCard(null);
      setDraftCard(data.card);
      setModalOpen(true);
      setQuickIdea("");
    } catch (err) {
      setGenError(reportClientError("NOR-302", err));
    } finally {
      setGenerating(false);
    }
  };

  const handleStart = async (card: CharacterCard) => {
    setStartingId(card.id);
    try {
      await onStartChat(card);
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-black">
      {/* Frosted Header + Generate Strip */}
      <div className="px-6 lg:px-8 py-5 border-b border-white/[0.08] bg-[#121214]/85 backdrop-blur-xl space-y-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-white text-balance">
              Characters ({characters.length})
            </h2>
            <p className="text-[13px] text-[#8E8E93] mt-0.5">
              Shared across all accounts · Generate from a short prompt or open a card to edit and start a chat
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingCard(null);
              setDraftCard(null);
              setModalOpen(true);
            }}
            className="ios-press h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            <span>New card</span>
          </button>
        </div>

        <form onSubmit={handleQuickGenerate} className="space-y-2">
          <div className="rounded-[14px] bg-[#1C1C1E] p-1.5 flex flex-col sm:flex-row gap-1.5 items-stretch sm:items-center">
            <div className="relative flex-1 min-w-0">
              <PenLine
                className="w-4 h-4 text-[#0A84FF] absolute left-3 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id="studio-quick-idea"
                type="text"
                aria-label="Generate character and story from prompt"
                value={quickIdea}
                onChange={(e) => setQuickIdea(e.target.value)}
                placeholder="Describe a character and story premise to draft…"
                className="w-full h-9 bg-transparent pl-9 pr-3 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={generating || !quickIdea.trim()}
              className="ios-press h-9 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-semibold text-[#0A84FF] flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
            >
              {generating && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A84FF]" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{generating ? "Generating…" : "Generate & review"}</span>
            </button>
          </div>
          <div aria-live="polite">
            {genError && <p className="ios-toast-in text-[12px] text-[#FF453A]"><ErrorNoticeText message={genError} /></p>}
          </div>
        </form>
      </div>

      {/* Master-Detail Contacts-style Workspace */}
      {characters.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-black">
          <div className="ios-view-in max-w-md rounded-[20px] bg-[#1C1C1E] p-8 text-center space-y-2">
            <p className="text-[16px] font-semibold text-white">
              No characters yet
            </p>
            <p className="text-[13px] text-[#8E8E93]">
              Write a premise above to draft one with AI, or click New card to create one manually.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-black">
          {/* Roster Column */}
          <div className="w-full md:w-72 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#121214]/70 flex flex-col max-h-60 md:max-h-none shrink-0">
            <div className="p-3 border-b border-white/[0.08]">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="studio-roster-search"
                  type="text"
                  aria-label="Search characters"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search…"
                  className="w-full h-9 rounded-[10px] bg-[#1C1C1E] pl-8 pr-3 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filtered.length === 0 ? (
                <p className="px-2 py-4 text-[12px] text-[#8E8E93] text-center">
                  No matches
                </p>
              ) : (
                filtered.map((card, idx) => {
                  const selected = activeCard?.id === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setSelectedId(card.id)}
                      style={{ animationDelay: `${Math.min(idx * 22, 180)}ms` }}
                      className={`ios-list-item ios-row-press w-full rounded-[12px] p-2.5 flex items-center gap-2.5 text-left ${
                        selected
                          ? "bg-[#0A84FF]/15"
                          : "hover:bg-white/[0.05]"
                      }`}
                    >
                      <AvatarBadge character={card} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[14px] font-medium truncate ${
                            selected ? "text-[#0A84FF]" : "text-white"
                          }`}
                        >
                          {card.name}
                        </div>
                        <div className="text-[12px] text-[#8E8E93] truncate">
                          {card.tagline || card.scenario || "No tagline"}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Detail Dossier Pane */}
          {activeCard && (
            <div className="flex-1 overflow-y-auto px-6 lg:px-10 py-7 bg-black">
              <div key={activeCard.id} className="max-w-2xl space-y-6 ios-view-in">
                {/* Contact-card Hero */}
                <div className="rounded-[20px] bg-[#1C1C1E] p-6 flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div ref={colorPickerRef} className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setColorPickerOpen((v) => !v)}
                        title="Change avatar color"
                        aria-label="Change avatar color"
                        aria-expanded={colorPickerOpen}
                        className="ios-press rounded-full hover:ring-2 hover:ring-[#0A84FF]/70 transition-shadow"
                      >
                        <AvatarBadge character={activeCard} size="lg" />
                      </button>

                      {colorPickerOpen && (
                        <div
                          role="dialog"
                          aria-label="Choose avatar color"
                          className="ios-popover-in origin-top-left absolute left-0 top-full mt-2 z-40 w-[216px] rounded-[18px] bg-[#2C2C2E]/95 backdrop-blur-xl border border-white/[0.1] p-3 shadow-2xl space-y-2"
                        >
                          <div className="text-[11px] font-medium text-[#8E8E93]">
                            Avatar color
                          </div>
                          <div className="grid grid-cols-5 gap-2">
                            {APPLE_AVATAR_SWATCHES.map((swatch) => {
                              const isCurrent =
                                resolveAvatarColorHex(
                                  activeCard.avatarColorHex,
                                  activeCard.name
                                ) === swatch.hex;
                              return (
                                <button
                                  key={swatch.hex}
                                  type="button"
                                  title={swatch.label}
                                  aria-label={`Color ${swatch.label}`}
                                  onClick={() => {
                                    setColorPickerOpen(false);
                                    void onSaveCard(
                                      {
                                        cardType: activeCard.cardType,
                                        name: activeCard.name,
                                        tagline: activeCard.tagline,
                                        personality: activeCard.personality,
                                        backstory: activeCard.backstory,
                                        appearance: activeCard.appearance,
                                        scenario: activeCard.scenario,
                                        firstMessage: activeCard.firstMessage,
                                        exampleDialogues:
                                          activeCard.exampleDialogues,
                                        tags: activeCard.tags,
                                        customRules: activeCard.customRules,
                                        avatarType: activeCard.avatarType,
                                        avatarValue: activeCard.avatarValue,
                                        avatarColorHex: swatch.hex,
                                      },
                                      activeCard.id
                                    );
                                  }}
                                  style={{ background: swatch.gradient }}
                                  className={`ios-press w-7 h-7 rounded-full ${
                                    isCurrent
                                      ? "ring-2 ring-white ring-offset-2 ring-offset-[#2C2C2E] scale-110"
                                      : "opacity-85 hover:opacity-100"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-[24px] font-bold tracking-[-0.02em] text-white text-balance">
                        {activeCard.name}
                      </h3>
                      <p className="text-[14px] text-[#A1A1AA] leading-relaxed">
                        {activeCard.tagline || "No tagline"}
                      </p>
                      {activeCard.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5">
                          {activeCard.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-full bg-[#2C2C2E] text-[12px] text-[#EBEBF5]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStart(activeCard)}
                      disabled={startingId === activeCard.id}
                      className="ios-press h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {startingId === activeCard.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <MessageSquarePlus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>Start chat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingCard(activeCard);
                        setDraftCard(null);
                        setModalOpen(true);
                      }}
                      className="ios-press h-9 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-medium text-white flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(activeCard)}
                      className="ios-press w-9 h-9 rounded-full text-[#FF453A] hover:bg-[#FF453A]/15 flex items-center justify-center"
                      title="Delete card"
                      aria-label={`Delete ${activeCard.name}`}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* iOS Inset Grouped Dossier Sections */}
                <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
                  <DossierSection label="Scenario" value={activeCard.scenario} />
                  <DossierSection label="Personality" value={activeCard.personality} />
                  {activeCard.sideCharacters && activeCard.sideCharacters.length > 0 && (
                    <section className="ios-list-item px-5 py-4 space-y-2.5">
                      <h4 className="text-[12px] font-medium text-[#8E8E93]">
                        Side characters ({activeCard.sideCharacters.length})
                      </h4>
                      <ul className="space-y-2.5">
                        {activeCard.sideCharacters.map((npc) => {
                          const theme = getSpeakerColorTheme(
                            npc.name,
                            resolveAvatarColorHex(activeCard.avatarColorHex, activeCard.name)
                          );
                          const npcImg = getSideCharacterAvatar(
                            activeCard.sideCharacterAvatars,
                            npc.name
                          );
                          return (
                            <li key={npc.name} className="flex items-start gap-3">
                              {npcImg ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={npcImg}
                                  alt={npc.name}
                                  className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5 select-none ring-1 ring-white/[0.12]"
                                />
                              ) : (
                                <div
                                  style={{ background: theme.avatarGradient }}
                                  className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 select-none"
                                  aria-hidden="true"
                                >
                                  {getSpeakerInitials(npc.name)}
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-baseline gap-2 min-w-0">
                                  <span
                                    className="text-[13.5px] font-semibold truncate"
                                    style={{ color: theme.nameHex }}
                                  >
                                    {npc.name}
                                  </span>
                                  {npc.role && (
                                    <span className="text-[12px] text-[#8E8E93] truncate">
                                      {npc.role}
                                    </span>
                                  )}
                                </div>
                                {npc.personality && (
                                  <p className="text-[13px] text-[#EBEBF5]/90 leading-snug">
                                    {npc.personality}
                                  </p>
                                )}
                                {npc.appearance && (
                                  <p className="text-[12px] text-[#8E8E93] leading-snug">
                                    Look: {npc.appearance}
                                  </p>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                  <DossierSection label="Appearance" value={activeCard.appearance} />
                  <DossierSection label="Backstory" value={activeCard.backstory} />
                  <DossierSection label="Opening greeting" value={activeCard.firstMessage} serif />
                  <DossierSection label="Example dialogues" value={activeCard.exampleDialogues} mono />
                  <DossierSection label="Custom rules" value={activeCard.customRules} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {modalOpen && (
        <CardEditorModal
          initialCard={editingCard}
          initialDraft={draftCard}
          onClose={() => setModalOpen(false)}
          onSave={async (input, existingId) => {
            const id = await onSaveCard(input, existingId);
            setSelectedId(id);
          }}
        />
      )}

      <IosConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : "Delete character?"}
        description="This removes the character from all your devices and cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deletingCard}
        onCancel={() => {
          if (!deletingCard) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeletingCard(true);
          try {
            await onDeleteCard(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeletingCard(false);
          }
        }}
      />
    </div>
  );
}

function DossierSection({
  label,
  value,
  serif,
  mono,
}: {
  label: string;
  value: string;
  serif?: boolean;
  mono?: boolean;
}) {
  if (!value?.trim()) return null;
  return (
    <section className="ios-list-item px-5 py-4 space-y-1.5">
      <h4 className="text-[12px] font-medium text-[#8E8E93]">{label}</h4>
      <p
        className={`text-[#EBEBF5] leading-relaxed whitespace-pre-wrap ${
          serif
            ? "font-serif text-[15.5px] leading-[1.75]"
            : mono
            ? "font-mono text-xs bg-black/50 rounded-[12px] p-3"
            : "text-[14.5px]"
        }`}
      >
        {value}
      </p>
    </section>
  );
}
