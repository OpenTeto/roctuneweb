"use client";

import React, { useEffect, useId, useRef } from "react";
import { Loader2 } from "lucide-react";

interface IosConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function IosConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: IosConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className="ios-backdrop-in fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="ios-alert-in w-full max-w-[300px] rounded-[18px] bg-[#2C2C2E]/95 backdrop-blur-2xl border border-white/[0.1] overflow-hidden text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-4 space-y-1.5">
          <h3
            id={titleId}
            className="text-[17px] font-semibold tracking-[-0.015em] text-white"
          >
            {title}
          </h3>
          {description && (
            <p
              id={descId}
              className="text-[13px] text-[#AEAEB2] leading-snug"
            >
              {description}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 border-t border-white/[0.1] divide-x divide-white/[0.1]">
          <button
            ref={cancelRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="ios-press h-11 text-[15px] font-normal text-[#0A84FF] hover:bg-white/[0.06] focus-visible:outline-none focus-visible:bg-white/[0.08] transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onConfirm()}
            className={`ios-press h-11 text-[15px] font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 focus-visible:outline-none ${
              destructive
                ? "text-[#FF453A] hover:bg-[#FF453A]/10 focus-visible:bg-[#FF453A]/15"
                : "text-[#0A84FF] hover:bg-[#0A84FF]/10 focus-visible:bg-[#0A84FF]/15"
            }`}
          >
            {loading && (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
