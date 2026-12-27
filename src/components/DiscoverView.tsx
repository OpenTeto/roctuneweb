"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Loader2,
  MessageSquarePlus,
  Plus,
  Search,
  Shuffle,
  Users,
  X,
} from "lucide-react";
import { CharacterCard, CharacterCardInput } from "@/lib/appwrite/schema";
import {
  DISCOVER_CATALOG,
  DISCOVER_CATEGORIES,
  DiscoverCategory,
  DiscoverEntry,
} from "@/lib/discover/catalog";
import { AvatarBadge } from "@/components/AvatarBadge";
import {
  getSpeakerColorTheme,
  getSpeakerInitials,
} from "@/lib/chat/speakerColors";

interface DiscoverViewProps {
  existingCharacters: CharacterCard[];
  publicCharacters?: CharacterCard[];
  onSaveCard: (input: CharacterCardInput, existingId?: string) => Promise<string>;
  onStartChat: (character: CharacterCard, titleOverride?: string) => Promise<void>;
  onOpenInStudio: (characterId: string) => void;
}

function formatCastLine(entry: DiscoverEntry): string {
  const names = [
    entry.card.name,
    ...(entry.card.sideCharacters ?? []).map((s) => s.name),
  ];
  return names.join(" · ");
}

function findMatchingCard(
  existing: CharacterCard[],
  entry: DiscoverEntry
): CharacterCard | undefined {
  const nameLower = entry.card.name.trim().toLowerCase();
  const taglineLower = entry.card.tagline.trim().toLowerCase();
  return existing.find(
    (c) =>
      c.name.trim().toLowerCase() === nameLower &&
      c.tagline.trim().toLowerCase() === taglineLower
  );
}

export function DiscoverView({
  existingCharacters,
  publicCharacters = [],
  onSaveCard,
  onStartChat,
  onOpenInStudio,
}: DiscoverViewProps) {
  const [category, setCategory] = useState<DiscoverCategory>("All");
  const [search, setSearch] = useState("");
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [previewEntry, setPreviewEntry] = useState<DiscoverEntry | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [justAddedIds, setJustAddedIds] = useState<Record<string, boolean>>({});
  const [errorText, setErrorText] = useState<string | null>(null);

  const combinedCatalog = useMemo<DiscoverEntry[]>(() => {
    const publicEntries: (DiscoverEntry & { sourceCard?: CharacterCard })[] =
      publicCharacters.map((c) => {
        const categories: DiscoverCategory[] = ["All", "Slice of Life"];
        if ((c.sideCharacters?.length ?? 0) > 0) categories.push("Group");
        return {
          id: `public-${c.id}`,
          title: c.name,
          categories,
          card: {
            cardType: c.cardType,
            name: c.name,
            tagline: c.tagline,
            personality: c.personality,
            backstory: c.backstory,
            appearance: c.appearance,
            scenario: c.scenario,
            firstMessage: c.firstMessage,
            exampleDialogues: c.exampleDialogues,
            tags: c.tags,
            customRules: c.customRules,
            sideCharacters: c.sideCharacters ?? [],
            avatarType: c.avatarType,
            avatarValue: c.avatarValue,
            avatarColorHex: c.avatarColorHex,
          },
        };
      });
    return [...DISCOVER_CATALOG, ...publicEntries];
  }, [publicCharacters]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedCatalog.filter((entry) => {
      if (category !== "All" && !entry.categories.includes(category)) {
        return false;
      }
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.card.name.toLowerCase().includes(q) ||
        entry.card.tagline.toLowerCase().includes(q) ||
        entry.card.tags.some((t) => t.toLowerCase().includes(q)) ||
        (entry.card.sideCharacters ?? []).some((s) =>
          s.name.toLowerCase().includes(q)
        )
      );
    });
  }, [combinedCatalog, category, search]);

  const spotlight = useMemo(() => {
    if (combinedCatalog.length === 0) return null;
    return combinedCatalog[spotlightIdx % combinedCatalog.length];
  }, [combinedCatalog, spotlightIdx]);

  const handleShuffle = () => {
    if (combinedCatalog.length <= 1) return;
    setSpotlightIdx((prev) => {
      const next =
        (prev + 1 + Math.floor(Math.random() * (combinedCatalog.length - 1))) %
        combinedCatalog.length;
      return next;
    });
  };

  const ensureCardExists = async (entry: DiscoverEntry): Promise<CharacterCard> => {
    if (entry.id.startsWith("public-")) {
      const pubId = entry.id.slice("public-".length);
      const found = publicCharacters.find((c) => c.id === pubId);
      if (found) return found;
    }
    const existing = findMatchingCard(existingCharacters, entry);
    if (existing) return existing;
    const newId = await onSaveCard({ ...entry.card, isPublic: false });
    const now = Date.now();
    return {
      ...entry.card,
      id: newId,
      isPublic: false,
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleStart = async (entry: DiscoverEntry) => {
    if (busyId || cloningId) return;
    setBusyId(entry.id);
    setErrorText(null);
    try {
      const card = await ensureCardExists(entry);
      await onStartChat(card, entry.title);
      setPreviewEntry(null);
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "Could not start chat. Please try again."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClone = async (entry: DiscoverEntry) => {
    if (busyId || cloningId) return;
    const existing = findMatchingCard(existingCharacters, entry);
    if (existing) {
      onOpenInStudio(existing.id);
      setPreviewEntry(null);
      return;
    }
    setCloningId(entry.id);
    setErrorText(null);
    try {
      await onSaveCard({ ...entry.card, isPublic: false });
      setJustAddedIds((prev) => ({ ...prev, [entry.id]: true }));
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "Could not add character. Please try again."
      );
    } finally {
      setCloningId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-black overflow-hidden">
      {/* Header */}
      <header className="px-5 sm:px-7 pt-5 pb-3 shrink-0 space-y-3 border-b border-white/[0.06] bg-black/80 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[24px] font-bold tracking-[-0.03em] text-white leading-tight">
              Discover
            </h1>
            <p className="text-[13px] text-[#8E8E93] mt-0.5">
              Ready-to-play characters &amp; group scenes. Pick one and start chatting.
            </p>
          </div>
          <button
            type="button"
            onClick={handleShuffle}
            className="ios-press h-9 px-3.5 rounded-full bg-[#1C1C1E] hover:bg-[#2C2C2E] border border-white/[0.08] text-[13px] font-medium text-white inline-flex items-center gap-1.5 shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#0A84FF]" strokeWidth={2} aria-hidden="true" />
            <span className="hidden sm:inline">Shuffle</span>
          </button>
        </div>

        {/* Search + Category Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative sm:w-[260px] shrink-0">
            <Search
              className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search characters or tags…"
              aria-label="Search Discover catalog"
              className="w-full h-9 rounded-[11px] bg-[#1C1C1E] pl-9 pr-8 text-[13.5px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-white"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {DISCOVER_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`ios-press h-8 px-3.5 rounded-full text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#F5F5F7] text-[#0A0A0A]"
                      : "bg-[#1C1C1E] text-[#AEAEB2] hover:bg-[#2C2C2E] hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Scrollable Catalog */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-6">
        {errorText && (
          <div className="rounded-[14px] bg-[#FF453A]/15 border border-[#FF453A]/30 px-4 py-2.5 text-[13px] text-[#FF6961] flex items-center justify-between gap-2">
            <span>{errorText}</span>
            <button
              type="button"
              onClick={() => setErrorText(null)}
              className="text-white/80 hover:text-white text-[12px] font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Featured Spotlight (only when browsing All without search) */}
        {category === "All" && !search.trim() && spotlight && (
          <section
            key={spotlight.id}
            className="ios-card-rise rounded-[22px] bg-[#1C1C1E] border border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
          >
            <div className="flex items-start gap-4 min-w-0">
              <AvatarBadge character={spotlight.card} size="lg" />
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#0A84FF]">
                    Featured pick
                  </span>
                  {(spotlight.card.sideCharacters?.length ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-[11px] text-[#AEAEB2]">
                      <Users className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        +{spotlight.card.sideCharacters!.length} side{" "}
                        {spotlight.card.sideCharacters!.length === 1 ? "char" : "chars"}
                      </span>
                    </span>
                  )}
                </div>
                <h2 className="text-[20px] font-bold tracking-[-0.02em] text-white">
                  {spotlight.title}
                </h2>
                <p className="text-[12px] text-[#8E8E93]">
                  {formatCastLine(spotlight)}
                </p>
                <p className="text-[13.5px] text-[#AEAEB2] leading-relaxed max-w-2xl">
                  {spotlight.card.tagline}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewEntry(spotlight)}
                className="ios-press h-10 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13.5px] font-medium text-white"
              >
                Preview
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleStart(spotlight)}
                className="ios-press h-10 px-5 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-[13.5px] font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {busyId === spotlight.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <MessageSquarePlus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                )}
                <span>Start chat</span>
              </button>
            </div>
          </section>
        )}

        {/* Results Grid */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-[15px] font-semibold text-white">No matches found</p>
            <p className="text-[13px] text-[#8E8E93]">
              Try a different category or clear your search.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filtered.map((entry, idx) => {
              const matched = findMatchingCard(existingCharacters, entry);
              const added = Boolean(matched || justAddedIds[entry.id]);
              const sideCount = entry.card.sideCharacters?.length ?? 0;

              return (
                <article
                  key={entry.id}
                  style={{ animationDelay: `${Math.min(idx, 10) * 30}ms` }}
                  className="ios-card-rise rounded-[18px] bg-[#1C1C1E] hover:bg-[#222225] border border-white/[0.06] p-4 flex flex-col justify-between gap-3.5 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewEntry(entry)}
                    className="text-left space-y-3 flex-1 min-w-0"
                  >
                    <div className="flex items-start gap-3">
                      <AvatarBadge character={entry.card} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-semibold text-white truncate">
                            {entry.title}
                          </h3>
                          <span className="text-[10.5px] font-medium text-[#8E8E93] uppercase tracking-[0.04em] shrink-0">
                            {sideCount > 0 ? "Group" : "Solo"}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-[#8E8E93] truncate mt-0.5">
                          {formatCastLine(entry)}
                        </p>
                        <p className="text-[12.5px] text-[#A1A1AA] line-clamp-2 mt-1 leading-snug">
                          {entry.card.tagline}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {sideCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0A84FF]/15 text-[11px] font-medium text-[#64B5FF]">
                          <Users className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>+{sideCount} side</span>
                        </span>
                      )}
                      {entry.card.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full bg-[#2C2C2E] text-[11px] text-[#AEAEB2]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                    <button
                      type="button"
                      disabled={cloningId === entry.id || busyId !== null}
                      onClick={() => void handleClone(entry)}
                      className="ios-press h-8 px-3 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-[#EBEBF5] inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      {cloningId === entry.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                      ) : added ? (
                        <Check className="w-3.5 h-3.5 text-[#30D158]" strokeWidth={2.25} aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>{matched ? "Edit" : added ? "Added" : "Add"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handleStart(entry)}
                      className="ios-press flex-1 h-8 px-3 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-[12.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {busyId === entry.id && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>Start chat</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Sheet */}
      {previewEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discover-preview-title"
          className="ios-backdrop-in fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!busyId) setPreviewEntry(null);
          }}
        >
          <div
            className="ios-sheet-in w-full max-w-xl max-h-[85vh] flex flex-col rounded-[24px] bg-[#1C1C1E] border border-white/[0.09] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge character={previewEntry.card} size="md" />
                <div className="min-w-0">
                  <h2
                    id="discover-preview-title"
                    className="text-[17px] font-semibold text-white truncate"
                  >
                    {previewEntry.title}
                  </h2>
                  <p className="text-[12px] text-[#8E8E93] truncate">
                    {formatCastLine(previewEntry)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                className="ios-press w-8 h-8 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[#AEAEB2] hover:text-white flex items-center justify-center"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <p className="text-[14px] text-white leading-relaxed">
                {previewEntry.card.tagline}
              </p>

              <div className="rounded-[14px] bg-[#161618] border border-white/[0.06] p-3.5 space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                  Scenario
                </p>
                <p className="text-[13px] text-[#EBEBF5] leading-relaxed">
                  {previewEntry.card.scenario}
                </p>
              </div>

              <div className="rounded-[14px] bg-[#161618] border border-white/[0.06] p-3.5 space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                  Personality
                </p>
                <p className="text-[13px] text-[#EBEBF5] leading-relaxed">
                  {previewEntry.card.personality}
                </p>
              </div>

              {(previewEntry.card.sideCharacters?.length ?? 0) > 0 && (
                <div className="rounded-[14px] bg-[#161618] border border-white/[0.06] p-3.5 space-y-2.5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                    Side characters ({previewEntry.card.sideCharacters!.length})
                  </p>
                  <div className="space-y-2">
                    {previewEntry.card.sideCharacters!.map((npc) => {
                      const theme = getSpeakerColorTheme(npc.name);
                      return (
                        <div key={npc.name} className="flex items-start gap-2.5">
                          <div
                            style={{ background: theme.avatarGradient }}
                            className="w-7 h-7 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5"
                            aria-hidden="true"
                          >
                            {getSpeakerInitials(npc.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold" style={{ color: theme.nameHex }}>
                              {npc.name}
                              {npc.role && (
                                <span className="ml-1.5 text-[11.5px] font-normal text-[#8E8E93]">
                                  {npc.role}
                                </span>
                              )}
                            </p>
                            <p className="text-[12px] text-[#AEAEB2] leading-snug">
                              {npc.personality}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-[14px] bg-[#161618] border border-white/[0.06] p-3.5 space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                  Opening scene
                </p>
                <p className="text-[12.5px] text-[#C7C7CC] whitespace-pre-line leading-relaxed">
                  {previewEntry.card.firstMessage}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.08] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={cloningId === previewEntry.id || busyId !== null}
                onClick={() => void handleClone(previewEntry)}
                className="ios-press h-10 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13.5px] font-medium text-white disabled:opacity-50"
              >
                {findMatchingCard(existingCharacters, previewEntry)
                  ? "Open in Characters"
                  : justAddedIds[previewEntry.id]
                  ? "Added to Characters"
                  : "Add to Characters"}
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleStart(previewEntry)}
                className="ios-press h-10 px-5 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-[13.5px] font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busyId === previewEntry.id && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                )}
                <span>Start chat</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
