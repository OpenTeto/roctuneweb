"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UserCircle2,
  X,
} from "lucide-react";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import { UserPersona } from "@/lib/appwrite/schema";
import { getAppleMonogramGradient } from "@/components/AvatarBadge";

interface PersonaPickerPopoverProps {
  personas: UserPersona[];
  activePersonaId: string;
  onSelectPersona: (id: string) => Promise<void>;
  onSavePersona: (
    input: { name: string; description: string },
    existingId?: string
  ) => Promise<string>;
  onDeletePersona: (id: string) => Promise<void>;
  onManageAll?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function PersonaPickerPopover({
  personas,
  activePersonaId,
  onSelectPersona,
  onSavePersona,
  onDeletePersona,
  onManageAll,
}: PersonaPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const activePersona = useMemo(
    () => personas.find((p) => p.id === activePersonaId) ?? null,
    [personas, activePersonaId]
  );

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const openNewForm = () => {
    setEditingId(null);
    setNameDraft("");
    setDescDraft("");
    setAiIdea("");
    setFormError(null);
    setConfirmDeleteId(null);
    setMode("form");
  };

  const openEditForm = (p: UserPersona) => {
    setEditingId(p.id);
    setNameDraft(p.name);
    setDescDraft(p.description);
    setAiIdea("");
    setFormError(null);
    setConfirmDeleteId(null);
    setMode("form");
  };

  const handleAiDraft = async () => {
    const clean = aiIdea.trim();
    if (!clean || generating) return;
    setGenerating(true);
    setFormError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate-persona", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (data?.persona) {
        setNameDraft(data.persona.name || "");
        setDescDraft(data.persona.description || "");
        setAiIdea("");
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "AI draft failed");
    } finally {
      setGenerating(false);
    }
  };

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setMode("list");
        setConfirmDeleteId(null);
        setFormError(null);
      }
      return next;
    });
  };

  const handleSelect = async (id: string) => {
    setConfirmDeleteId(null);
    setOpen(false);
    await onSelectPersona(id);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameDraft.trim();
    if (!cleanName || saving) return;
    setSaving(true);
    setFormError(null);
    try {
      const savedId = await onSavePersona(
        { name: cleanName, description: descDraft.trim() },
        editingId ?? undefined
      );
      if (!editingId) {
        await onSelectPersona(savedId);
        setOpen(false);
      }
      setMode("list");
      setEditingId(null);
      setNameDraft("");
      setDescDraft("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save persona");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeletePersona(id);
      if (activePersonaId === id) {
        await onSelectPersona("");
      }
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Select or manage user persona"
        className="ios-press h-8 pl-2 pr-2.5 rounded-full bg-[#1C1C1E] hover:bg-[#2C2C2E] border border-white/[0.1] flex items-center gap-1.5"
      >
        {activePersona ? (
          <span
            style={{ background: getAppleMonogramGradient(undefined, activePersona.name) }}
            className="w-5 h-5 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
          >
            {getInitials(activePersona.name)}
          </span>
        ) : (
          <UserCircle2
            className="w-4 h-4 text-[#8E8E93] shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        )}
        <span className="text-[12px] font-medium text-white max-w-[100px] sm:max-w-[130px] truncate">
          {activePersona ? activePersona.name : "User"}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#8E8E93] transition-transform duration-150 shrink-0 ${
            open ? "rotate-180" : ""
          }`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="User personas"
          className="ios-popover-in ios-glass-popover absolute right-0 top-full mt-2 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-[22px] border border-white/[0.11] overflow-hidden"
        >
          {mode === "list" ? (
            <div key="list" className="ios-slide-right">
              <div className="px-4 h-12 border-b border-[#38383A]/60 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[14px] font-semibold text-white">
                    Personas
                  </span>
                  <span className="text-[12px] text-[#8E8E93]">
                    ({personas.length})
                  </span>
                </div>

                <button
                  type="button"
                  onClick={openNewForm}
                  className="ios-press h-7 px-2.5 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[#0A84FF] text-[12px] font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>New</span>
                </button>
              </div>

              <div className="max-h-[320px] overflow-y-auto p-2 space-y-1">
                {/* Default User */}
                <button
                  type="button"
                  onClick={() => void handleSelect("")}
                  className={`ios-row-press w-full rounded-[12px] p-2.5 flex items-center gap-2.5 text-left ${
                    activePersonaId === ""
                      ? "bg-[#0A84FF]/12"
                      : "hover:bg-[#2C2C2E]/80"
                  }`}
                >
                  <span className="w-8 h-8 rounded-full bg-[#2C2C2E] flex items-center justify-center shrink-0">
                    <UserCircle2
                      className="w-4 h-4 text-[#8E8E93]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[14px] font-medium text-white truncate">
                        Default User
                      </span>
                      {activePersonaId === "" && (
                        <Check
                          className="ios-scale-in w-3.5 h-3.5 text-[#0A84FF] shrink-0"
                          strokeWidth={2.25}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="text-[12px] text-[#8E8E93] truncate">
                      No custom persona description
                    </div>
                  </div>
                </button>

                {/* Saved Personas */}
                {personas.map((p) => {
                  const isActive = p.id === activePersonaId;
                  const isConfirming = confirmDeleteId === p.id;
                  const isDeleting = deletingId === p.id;

                  return (
                    <div
                      key={p.id}
                      className={`ios-row-press group rounded-[12px] p-2.5 flex items-start gap-2.5 ${
                        isActive ? "bg-[#0A84FF]/12" : "hover:bg-[#2C2C2E]/80"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelect(p.id)}
                        className="flex-1 min-w-0 flex items-start gap-2.5 text-left"
                      >
                        <span
                          style={{ background: getAppleMonogramGradient(undefined, p.name) }}
                          className="w-8 h-8 rounded-full text-white text-[12px] font-semibold flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                        >
                          {getInitials(p.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14px] font-medium text-white truncate">
                              {p.name}
                            </span>
                            {isActive && (
                              <Check
                                className="ios-scale-in w-3.5 h-3.5 text-[#0A84FF] shrink-0"
                                strokeWidth={2.25}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <p className="text-[12px] text-[#8E8E93] line-clamp-2 leading-snug mt-0.5">
                            {p.description || "No description"}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0 pt-0.5">
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleConfirmDelete(p.id)}
                              className="ios-scale-in ios-press h-7 px-2.5 rounded-full bg-[#FF453A] hover:bg-[#FF453A]/90 text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
                            >
                              {isDeleting && (
                                <Loader2
                                  className="w-3 h-3 animate-spin"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              )}
                              <span>Delete</span>
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              aria-label="Cancel delete"
                              className="p-1.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] transition-colors"
                            >
                              <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditForm(p)}
                              aria-label={`Edit ${p.name}`}
                              title="Edit persona"
                              className="p-1.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              aria-label={`Delete ${p.name}`}
                              title="Delete persona"
                              className="p-1.5 rounded-full text-[#8E8E93] hover:text-[#FF453A] hover:bg-[#FF453A]/15 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-3.5 py-2.5 border-t border-[#38383A]/60 flex items-center justify-between">
                <span className="text-[11px] text-[#8E8E93]">
                  Injected as <code className="font-mono text-[#0A84FF]">{"{{user}}"}</code>
                </span>
                {onManageAll && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onManageAll();
                    }}
                    className="text-[12px] font-medium text-[#0A84FF] hover:text-[#409CFF] transition-colors"
                  >
                    Manage all
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div key="form" className="ios-slide-left">
              <div className="px-3.5 h-12 border-b border-[#38383A]/60 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setMode("list");
                    setFormError(null);
                  }}
                  className="text-[13px] font-medium text-[#0A84FF] hover:text-[#409CFF] flex items-center gap-0.5 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  <span>Back</span>
                </button>
                <span className="text-[14px] font-semibold text-white">
                  {editingId ? "Edit persona" : "New persona"}
                </span>
                <span className="w-12" aria-hidden="true" />
              </div>

              <form onSubmit={handleSubmitForm} className="p-4 space-y-3">
                <div className="rounded-[12px] bg-[#2C2C2E] p-1 flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="Quick AI persona draft idea"
                    value={aiIdea}
                    onChange={(e) => setAiIdea(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAiDraft();
                      }
                    }}
                    placeholder="Quick AI draft idea…"
                    className="flex-1 min-w-0 h-8 bg-transparent px-2.5 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAiDraft()}
                    disabled={generating || !aiIdea.trim()}
                    className="ios-press h-8 px-3 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[#0A84FF] text-[12px] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    {generating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{generating ? "…" : "AI"}</span>
                  </button>
                </div>

                {formError && (
                  <div className="rounded-[10px] bg-[#FF453A]/15 px-3 py-2 text-[12px] text-[#FF453A]">
                    {formError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="popover-persona-name"
                    className="block text-[12px] font-medium text-[#8E8E93] mb-1"
                  >
                    Name *
                  </label>
                  <input
                    id="popover-persona-name"
                    type="text"
                    autoFocus
                    required
                    maxLength={80}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="e.g. Mert…"
                    className="w-full h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="popover-persona-desc"
                    className="block text-[12px] font-medium text-[#8E8E93] mb-1"
                  >
                    Description
                  </label>
                  <textarea
                    id="popover-persona-desc"
                    rows={6}
                    maxLength={3000}
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    placeholder="Appearance, personality, role in scene…"
                    className="w-full rounded-[12px] bg-[#2C2C2E] p-3 text-[13px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving || !nameDraft.trim()}
                  className="ios-press w-full h-10 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {saving && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>{editingId ? "Save changes" : "Save & use"}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
