"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Edit3,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { CharacterCard, ChatSession } from "@/lib/appwrite/schema";
import { AvatarBadge } from "@/components/AvatarBadge";

interface ChatsViewProps {
  chats: ChatSession[];
  characters: CharacterCard[];
  activeChatId: string | null;
  onOpenChat: (chatId: string) => void;
  onStartNewChat: (character: CharacterCard) => Promise<void>;
  onRenameChat: (chatId: string, title: string) => Promise<void>;
  onDeleteChat: (chatId: string) => Promise<void>;
  onDeleteChats?: (chatIds: string[]) => void;
  onGoToStudio: () => void;
}

export function ChatsView({
  chats,
  characters,
  activeChatId,
  onOpenChat,
  onStartNewChat,
  onRenameChat,
  onDeleteChat,
  onDeleteChats,
  onGoToStudio,
}: ChatsViewProps) {
  const [search, setSearch] = useState("");
  const [charFilter, setCharFilter] = useState<string>("ALL");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [startingCharId, setStartingCharId] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [justRenamedId, setJustRenamedId] = useState<string | null>(null);
  const renameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (renameTimerRef.current) {
        clearTimeout(renameTimerRef.current);
      }
    };
  }, []);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((c) => {
      if (charFilter !== "ALL" && c.characterId !== charFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.characterName.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
      );
    });
  }, [chats, charFilter, search]);

  const handleStart = async (char: CharacterCard) => {
    setStartingCharId(char.id);
    try {
      await onStartNewChat(char);
      setPickerOpen(false);
    } finally {
      setStartingCharId(null);
    }
  };

  const handleSaveRename = async (chatId: string) => {
    const clean = titleDraft.trim();
    setEditingChatId(null);
    if (!clean) return;
    if (renameTimerRef.current) {
      clearTimeout(renameTimerRef.current);
    }
    setJustRenamedId(chatId);
    renameTimerRef.current = setTimeout(() => {
      setJustRenamedId((curr) => (curr === chatId ? null : curr));
    }, 780);
    await onRenameChat(chatId, clean);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-black">
      <div className="px-6 lg:px-10 py-8 max-w-4xl mx-auto w-full space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] text-white text-balance">
              Messages ({chats.length})
            </h2>
            <p className="text-[13px] text-[#8E8E93] mt-0.5">
              Open an existing conversation, rename it, or start a fresh session
            </p>
          </div>

          <div className="flex items-center gap-2">
            {chats.length > 0 && onDeleteChats && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds(new Set());
                }}
                className="ios-press h-9 px-3.5 rounded-full bg-[#1C1C1E] hover:bg-[#2C2C2E] text-[13px] font-medium text-[#0A84FF]"
              >
                {selectMode ? "Done" : "Select"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="ios-press h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center gap-1.5"
            >
              {pickerOpen ? (
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{pickerOpen ? "Close" : "New chat"}</span>
            </button>
          </div>
        </div>

        {/* Bulk Selection Bar */}
        {selectMode && (
          <div className="ios-collapse-in rounded-[14px] bg-[#1C1C1E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.size === filteredChats.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(filteredChats.map((c) => c.id)));
                  }
                }}
                className="font-medium text-[#0A84FF] hover:text-[#409CFF]"
              >
                {selectedIds.size === filteredChats.length && filteredChats.length > 0
                  ? "Deselect all"
                  : "Select all"}
              </button>
              <span className="text-[#8E8E93]">
                {selectedIds.size} selected
              </span>
            </div>

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => {
                if (onDeleteChats && selectedIds.size > 0) {
                  onDeleteChats(Array.from(selectedIds));
                  setSelectMode(false);
                  setSelectedIds(new Set());
                }
              }}
              className="ios-press h-8 px-3.5 rounded-full bg-[#FF453A] hover:bg-[#FF6961] text-white text-[12px] font-semibold disabled:opacity-40"
            >
              Delete selected ({selectedIds.size})
            </button>
          </div>
        )}

        {/* Inline Character Picker */}
        {pickerOpen && (
          <div className="ios-collapse-in rounded-[16px] bg-[#1C1C1E] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-[#EBEBF5]">
                Select a character to start a session
              </span>
              {characters.length === 0 && (
                <button
                  type="button"
                  onClick={onGoToStudio}
                  className="text-[13px] font-medium text-[#0A84FF] hover:text-[#409CFF]"
                >
                  Open Characters
                </button>
              )}
            </div>

            {characters.length === 0 ? (
              <p className="text-[13px] text-[#8E8E93]">
                No characters saved yet. Create one in Characters first.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                {characters.map((char) => (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => void handleStart(char)}
                    disabled={startingCharId !== null}
                    className="ios-row-press rounded-[12px] bg-[#2C2C2E] hover:bg-[#3A3A3C] p-3 flex items-center gap-2.5 text-left disabled:opacity-50"
                  >
                    <AvatarBadge character={char} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium text-white truncate">
                        {char.name}
                      </div>
                      <div className="text-[12px] text-[#8E8E93] truncate">
                        {char.tagline || "Start new session"}
                      </div>
                    </div>
                    {startingCharId === char.id && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin text-[#0A84FF] shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Search & Character Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search
              className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="chats-search"
              type="text"
              aria-label="Search chats"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats…"
              className="w-full h-10 rounded-[12px] bg-[#1C1C1E] pl-10 pr-3 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
            />
          </div>

          <select
            value={charFilter}
            onChange={(e) => setCharFilter(e.target.value)}
            className="h-10 rounded-[12px] bg-[#1C1C1E] px-3.5 text-[13px] text-white focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
            aria-label="Filter by character"
          >
            <option value="ALL">All characters</option>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* iOS Inset Grouped Chats List */}
        {filteredChats.length === 0 ? (
          <div className="ios-view-in rounded-[16px] bg-[#1C1C1E] p-10 text-center">
            <p className="text-[14px] text-[#8E8E93]">
              {chats.length === 0
                ? "No chats yet. Click New chat above to start a conversation."
                : "No chats match your current search or filter."}
            </p>
          </div>
        ) : (
          <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
            {filteredChats.map((chat, idx) => {
              const card = characters.find((c) => c.id === chat.characterId);
              const isActive = chat.id === activeChatId;
              const isEditing = editingChatId === chat.id;
              const isSelected = selectedIds.has(chat.id);
              const justRenamed = justRenamedId === chat.id;

              const toggleSelect = () => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(chat.id)) next.delete(chat.id);
                  else next.add(chat.id);
                  return next;
                });
              };

              return (
                <div
                  key={chat.id}
                  onClick={selectMode ? toggleSelect : undefined}
                  style={{ animationDelay: `${Math.min(idx * 20, 180)}ms` }}
                  className={`ios-list-item ios-row-press px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center gap-3.5 ${
                    selectMode ? "cursor-pointer" : ""
                  } ${
                    isSelected
                      ? "bg-[#0A84FF]/15"
                      : isActive
                      ? "bg-[#2C2C2E]/80"
                      : "hover:bg-[#2C2C2E]/50"
                  } ${justRenamed ? "ios-row-flash" : ""}`}
                >
                  {selectMode && (
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? "bg-[#0A84FF] border-[#0A84FF] text-white"
                          : "border-[#636366]"
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="ios-scale-in w-3 h-3" strokeWidth={2.5} />}
                    </span>
                  )}

                  <AvatarBadge
                    character={
                      card ?? {
                        name: chat.characterName,
                        avatarType: "INITIALS",
                        avatarValue: "",
                        avatarColorHex: "#8E8E93",
                      }
                    }
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveRename(chat.id);
                        }}
                        className="ios-scale-in flex items-center gap-2 max-w-sm"
                      >
                        <input
                          autoFocus
                          aria-label="Rename chat title"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          className="flex-1 min-w-0 h-8 rounded-[10px] bg-[#2C2C2E] px-2.5 text-[13px] text-white focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                        />
                        <button
                          type="submit"
                          className="ios-press h-8 px-2.5 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-xs font-semibold flex items-center"
                          aria-label="Save title"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          key={`${chat.id}-${chat.title}`}
                          type="button"
                          onClick={(e) => {
                            if (selectMode) return;
                            e.stopPropagation();
                            onOpenChat(chat.id);
                          }}
                          className={`text-[15px] font-medium text-white hover:text-[#0A84FF] truncate text-left transition-colors ${
                            justRenamed ? "ios-title-swap" : ""
                          }`}
                        >
                          {chat.title}
                        </button>
                        {justRenamed && (
                          <span
                            className="ios-check-pop w-4 h-4 rounded-full bg-[#30D158]/20 text-[#30D158] flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
                          </span>
                        )}
                        <span className="text-[13px] text-[#8E8E93] shrink-0">
                          · {chat.characterName}
                        </span>
                        {isActive && (
                          <span className="text-[11px] font-semibold text-[#0A84FF] shrink-0">
                            current
                          </span>
                        )}
                      </div>
                    )}

                    <p className="text-[13px] text-[#8E8E93] truncate mt-0.5">
                      {chat.lastMessagePreview || "No messages yet"}
                    </p>
                  </div>

                  {!selectMode && (
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      <span className="hidden md:inline text-[12px] font-mono tabular-nums text-[#8E8E93] mr-2">
                        {new Date(chat.updatedAt).toLocaleDateString()}
                      </span>

                      <button
                        type="button"
                        onClick={() => onOpenChat(chat.id)}
                        className="ios-press h-8 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-white"
                      >
                        Open
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingChatId(chat.id);
                          setTitleDraft(chat.title);
                        }}
                        className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-white hover:bg-white/[0.1] transition-colors"
                        title="Rename chat"
                        aria-label={`Rename ${chat.title}`}
                      >
                        <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDeleteChat(chat.id)}
                        className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-[#FF453A] hover:bg-[#FF453A]/15 transition-colors"
                        title="Delete chat"
                        aria-label={`Delete ${chat.title}`}
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
