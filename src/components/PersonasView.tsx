"use client";

import React, { useState } from "react";
import { Check, Edit3, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { UserPersona } from "@/lib/appwrite/schema";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import { reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import { IosConfirmDialog } from "@/components/IosConfirmDialog";

interface PersonasViewProps {
  personas: UserPersona[];
  activePersonaId: string;
  onSavePersona: (
    input: { name: string; description: string },
    existingId?: string
  ) => Promise<string>;
  onDeletePersona: (id: string) => Promise<void>;
  onSetActivePersona: (id: string) => Promise<void>;
}

export function PersonasView({
  personas,
  activePersonaId,
  onSavePersona,
  onDeletePersona,
  onSetActivePersona,
}: PersonasViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiIdea, setAiIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserPersona | null>(null);
  const [deletingPersona, setDeletingPersona] = useState(false);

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
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (data?.persona) {
        setName(data.persona.name || "");
        setDescription(data.persona.description || "");
        setAiIdea("");
      }
    } catch (err) {
      setGenError(reportClientError("NOR-303", err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const id = await onSavePersona(
        { name: name.trim(), description: description.trim() },
        editingId ?? undefined
      );
      if (!activePersonaId) {
        await onSetActivePersona(id);
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-black">
      <div className="px-6 lg:px-8 py-8 max-w-3xl mx-auto w-full space-y-6">
        <div>
          <h2 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] text-white text-balance">
            Personas
          </h2>
          <p className="text-[13px] text-[#8E8E93] mt-1">
            Controls how <code className="font-mono text-[#0A84FF]">{"{{user}}"}</code>{" "}
            is injected into roleplay prompts and greetings
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-[16px] bg-[#1C1C1E] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold text-white">
              {editingId ? "Edit persona" : "Create persona"}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[13px] font-medium text-[#0A84FF] hover:text-[#409CFF]"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="rounded-[14px] bg-[#2C2C2E] p-1.5 flex flex-col sm:flex-row gap-1.5 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-0">
                <Sparkles
                  className="w-4 h-4 text-[#0A84FF] absolute left-3 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="persona-ai-idea"
                  type="text"
                  value={aiIdea}
                  onChange={(e) => setAiIdea(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAiDraft();
                    }
                  }}
                  placeholder="Describe a persona idea to auto-fill with AI…"
                  className="w-full h-9 bg-transparent pl-9 pr-3 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleAiDraft()}
                disabled={generating || !aiIdea.trim()}
                className="ios-press h-9 px-4 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[13px] font-semibold text-[#0A84FF] flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                {generating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{generating ? "Drafting…" : "Draft with AI"}</span>
              </button>
            </div>
            {genError && <p className="ios-toast-in text-[12px] text-[#FF453A] px-1"><ErrorNoticeText message={genError} /></p>}
          </div>

          <div>
            <label
              htmlFor="persona-name"
              className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
            >
              Persona name *
            </label>
            <input
              id="persona-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex…"
              className="w-full h-10 rounded-[12px] bg-[#2C2C2E] px-3.5 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
            />
          </div>

          <div>
            <label
              htmlFor="persona-desc"
              className="block text-[12px] font-medium text-[#8E8E93] mb-1.5"
            >
              Description (appearance, background, role in scene)
            </label>
            <textarea
              id="persona-desc"
              rows={7}
              maxLength={3000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe who you are in the roleplay…"
              className="w-full rounded-[12px] bg-[#2C2C2E] p-3.5 text-[14px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="ios-press h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{editingId ? "Update persona" : "Save persona"}</span>
            </button>
          </div>
        </form>

        {personas.length === 0 ? (
          <div className="ios-view-in rounded-[16px] bg-[#1C1C1E] p-8 text-center text-[13px] text-[#8E8E93]">
            No personas saved yet. Default name &ldquo;User&rdquo; is used until you create one.
          </div>
        ) : (
          <div className="rounded-[16px] bg-[#1C1C1E] divide-y divide-[#38383A]/60 overflow-hidden">
            {personas.map((p, idx) => {
              const isActive = p.id === activePersonaId;
              return (
                <div
                  key={p.id}
                  style={{ animationDelay: `${Math.min(idx * 24, 180)}ms` }}
                  className={`ios-list-item ios-row-press p-4 flex flex-wrap items-start justify-between gap-4 ${
                    isActive ? "bg-[#2C2C2E]/70" : "hover:bg-[#2C2C2E]/40"
                  }`}
                >
                  <div className="space-y-1 flex-1 min-w-[200px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-medium text-white">
                        {p.name}
                      </span>
                      {isActive && (
                        <span className="ios-scale-in text-[11px] font-semibold text-[#0A84FF]">
                          active
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#A1A1AA] leading-relaxed whitespace-pre-wrap">
                      {p.description || "No description provided"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetActivePersona(isActive ? "" : p.id)}
                      className={`ios-press h-8 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 ${
                        isActive
                          ? "bg-[#0A84FF]/20 text-[#0A84FF]"
                          : "bg-[#2C2C2E] text-white hover:bg-[#3A3A3C]"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>{isActive ? "Selected" : "Set active"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(p.id);
                        setName(p.name);
                        setDescription(p.description);
                      }}
                      className="ios-press p-1.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] transition-colors"
                      aria-label={`Edit ${p.name}`}
                    >
                      <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="ios-press p-1.5 rounded-full text-[#8E8E93] hover:text-[#FF453A] hover:bg-[#FF453A]/15 transition-colors"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <IosConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : "Delete persona?"}
        description="This persona will be permanently removed from your account."
        confirmLabel="Delete"
        destructive
        loading={deletingPersona}
        onCancel={() => {
          if (!deletingPersona) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeletingPersona(true);
          try {
            await onDeletePersona(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeletingPersona(false);
          }
        }}
      />
    </div>
  );
}
