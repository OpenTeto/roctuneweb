"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlignLeft, Check, FileCode2, FileText, Loader2, Share } from "lucide-react";
import { ChatMessage } from "@/lib/appwrite/schema";
import {
  buildChatExport,
  ChatExportFormat,
  triggerBrowserDownload,
} from "@/lib/export/chatExport";

interface ChatExportPopoverProps {
  chatId: string;
  chatTitle: string;
  characterName: string;
  userName: string;
  loadedCount: number;
  hasMoreOlder: boolean;
  disabled?: boolean;
  onResolveAllMessages: (
    onProgress?: (loaded: number) => void
  ) => Promise<ChatMessage[]>;
}

const EXPORT_OPTIONS: Array<{
  format: ChatExportFormat;
  label: string;
  ext: string;
  subtitle: string;
  tileGradient: string;
  Icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
    "aria-hidden"?: boolean;
  }>;
}> = [
  {
    format: "html",
    label: "Web Transcript",
    ext: ".html",
    subtitle: "Styled dark chat view",
    tileGradient: "linear-gradient(180deg, #3B9EFF 0%, #007AFF 100%)",
    Icon: FileCode2,
  },
  {
    format: "md",
    label: "Markdown",
    ext: ".md",
    subtitle: "Formatted with *actions*",
    tileGradient: "linear-gradient(180deg, #C77DFF 0%, #9B30D9 100%)",
    Icon: FileText,
  },
  {
    format: "txt",
    label: "Plain Text",
    ext: ".txt",
    subtitle: "Clean readable log",
    tileGradient: "linear-gradient(180deg, #4CD964 0%, #248A3D 100%)",
    Icon: AlignLeft,
  },
];

export function ChatExportPopover({
  chatId,
  chatTitle,
  characterName,
  userName,
  loadedCount,
  hasMoreOlder,
  disabled = false,
  onResolveAllMessages,
}: ChatExportPopoverProps) {
  const [open, setOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ChatExportFormat | null>(null);
  const [completedFormat, setCompletedFormat] = useState<ChatExportFormat | null>(null);
  const [triggerSuccess, setTriggerSuccess] = useState(false);
  const [progressCount, setProgressCount] = useState<number | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeChatIdRef = useRef(chatId);

  useEffect(() => {
    activeChatIdRef.current = chatId;
    setOpen(false);
    setExportingFormat(null);
    setCompletedFormat(null);
    setTriggerSuccess(false);
    setProgressCount(null);
    setErrorText(null);
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
  }, [chatId]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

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

  const handleExport = async (format: ChatExportFormat) => {
    if (exportingFormat !== null || disabled) return;
    const requestChatId = chatId;
    setExportingFormat(format);
    setCompletedFormat(null);
    setErrorText(null);
    setProgressCount(hasMoreOlder ? loadedCount : null);

    try {
      const allMessages = await onResolveAllMessages((count) => {
        if (activeChatIdRef.current === requestChatId) {
          setProgressCount(count);
        }
      });
      if (activeChatIdRef.current !== requestChatId) return;

      if (allMessages.length === 0) {
        setErrorText("No messages to export.");
        return;
      }

      const result = buildChatExport(format, {
        chatTitle,
        characterName,
        userName,
        messages: allMessages,
      });

      if (result.messageCount === 0) {
        setErrorText("No messages to export.");
        return;
      }

      triggerBrowserDownload(result.filename, result.content, result.mimeType);
      setCompletedFormat(format);
      setTriggerSuccess(true);

      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        if (activeChatIdRef.current === requestChatId) {
          setOpen(false);
          setCompletedFormat(null);
        }
      }, 520);

      if (successTimerRef.current) clearTimeout(successTimerRef.current);
      successTimerRef.current = setTimeout(() => {
        if (activeChatIdRef.current === requestChatId) {
          setTriggerSuccess(false);
        }
      }, 1750);
    } catch {
      if (activeChatIdRef.current === requestChatId) {
        setErrorText("Could not load full chat history.");
      }
    } finally {
      if (activeChatIdRef.current === requestChatId) {
        setExportingFormat(null);
        setProgressCount(null);
      }
    }
  };

  const isExporting = exportingFormat !== null;
  const countLabel = hasMoreOlder
    ? `${loadedCount}+ messages`
    : `${loadedCount} ${loadedCount === 1 ? "message" : "messages"}`;

  const completedExt = completedFormat
    ? EXPORT_OPTIONS.find((o) => o.format === completedFormat)?.ext ?? ""
    : "";

  const renderRows = (isMobileSheet: boolean) => (
    <div className="py-1">
      {EXPORT_OPTIONS.map((opt, idx) => {
        const isBusy = exportingFormat === opt.format;
        const isDone = completedFormat === opt.format;
        const Icon = opt.Icon;
        return (
          <React.Fragment key={opt.format}>
            {idx > 0 && (
              <div
                className="ml-[56px] mr-3 h-[0.5px] bg-white/[0.08]"
                aria-hidden="true"
              />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={isExporting}
              onClick={() => void handleExport(opt.format)}
              style={{ animationDelay: `${idx * 35}ms` }}
              className={`ios-list-item ios-row-press w-full px-3.5 ${
                isMobileSheet ? "min-h-[54px] py-2.5" : "py-2.5"
              } flex items-center gap-3 text-left transition-colors ${
                isExporting && !isBusy
                  ? "opacity-45 cursor-not-allowed"
                  : "hover:bg-white/[0.06] active:bg-white/[0.1]"
              }`}
            >
              <span
                style={{ background: opt.tileGradient }}
                className="w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_8px_rgba(0,0,0,0.28)]"
              >
                <Icon className="w-4 h-4" strokeWidth={1.9} aria-hidden />
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-medium tracking-[-0.015em] text-white leading-tight">
                  {opt.label}
                </div>
                <div className="text-[11.5px] text-[#8E8E93] truncate mt-0.5">
                  {opt.subtitle}
                </div>
              </div>
              <div className="shrink-0 flex items-center justify-center min-w-[42px]">
                {isBusy ? (
                  <Loader2
                    className="w-4 h-4 animate-spin text-[#0A84FF]"
                    strokeWidth={2}
                    aria-hidden
                  />
                ) : isDone ? (
                  <span className="ios-check-pop w-5 h-5 rounded-full bg-[#30D158]/20 text-[#30D158] flex items-center justify-center">
                    <Check className="w-3 h-3" strokeWidth={2.75} aria-hidden />
                  </span>
                ) : (
                  <span className="text-[11px] font-medium tracking-[-0.01em] text-[#AEAEB2] bg-white/[0.07] px-2 py-0.5 rounded-full">
                    {opt.ext}
                  </span>
                )}
              </div>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );

  const renderFooter = () => (
    <div className="px-4 py-2.5 border-t border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-2">
      {errorText ? (
        <p className="text-[11.5px] font-medium text-[#FF453A]">{errorText}</p>
      ) : completedExt ? (
        <p className="text-[11.5px] font-medium text-[#30D158] flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 ios-check-pop" strokeWidth={2.5} aria-hidden />
          <span>Saved {completedExt}</span>
        </p>
      ) : progressCount !== null ? (
        <p className="text-[11.5px] text-[#AEAEB2] tabular-nums flex items-center gap-1.5">
          <Loader2 className="w-3 h-3 animate-spin text-[#0A84FF]" strokeWidth={2} aria-hidden />
          <span>Loading history… ({progressCount})</span>
        </p>
      ) : (
        <p className="text-[11px] text-[#8E8E93]">
          Saved locally on this device
        </p>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled && !isExporting}
        onClick={() => {
          if (disabled && !isExporting) return;
          setErrorText(null);
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Export chat"
        title="Export chat"
        className={`ios-press h-8 w-8 rounded-full flex items-center justify-center border ${
          triggerSuccess
            ? "bg-[#30D158]/16 text-[#30D158] border-[#30D158]/35 shadow-[0_0_16px_rgba(48,209,88,0.18)]"
            : open
            ? "bg-[#0A84FF]/18 text-[#0A84FF] border-[#0A84FF]/40"
            : disabled
            ? "border-white/[0.06] bg-[#1C1C1E]/60 text-[#636366] cursor-not-allowed"
            : "border-white/[0.1] bg-[#1C1C1E]/90 text-[#AEAEB2] hover:text-white hover:bg-[#2C2C2E]"
        }`}
      >
        {isExporting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A84FF]" strokeWidth={2} aria-hidden />
        ) : triggerSuccess ? (
          <Check className="w-3.5 h-3.5 ios-check-pop text-[#30D158]" strokeWidth={2.5} aria-hidden />
        ) : (
          <Share className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden />
        )}
      </button>

      {open && (
        <>
          {/* Desktop iOS Frosted Context Popover */}
          <div
            role="menu"
            aria-label="Export chat options"
            className="hidden sm:block ios-popover-in ios-glass-popover origin-top-right absolute right-0 top-full mt-2 z-50 w-[276px] rounded-[22px] border border-white/[0.11] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-white">
                Export Chat
              </span>
              <span className="text-[11px] font-medium text-[#AEAEB2] bg-white/[0.07] px-2 py-0.5 rounded-full tabular-nums">
                {countLabel}
              </span>
            </div>
            {renderRows(false)}
            {renderFooter()}
          </div>

          {/* Mobile iOS Bottom Action Sheet */}
          <div
            className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            aria-label="Export chat options"
          >
            <div
              className="ios-backdrop-in fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => !isExporting && setOpen(false)}
            />
            <div className="relative z-10 w-full max-w-md mx-auto">
              <div className="ios-sheet-in ios-glass-popover rounded-[24px] border border-white/[0.11] overflow-hidden">
                <div className="pt-2.5 pb-1 flex justify-center" aria-hidden="true">
                  <span className="w-9 h-1 rounded-full bg-white/25" />
                </div>
                <div className="px-4 pt-1.5 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold tracking-[-0.02em] text-white">
                      Export Chat
                    </div>
                    <div className="text-[12px] text-[#8E8E93] truncate">
                      {chatTitle}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#AEAEB2] bg-white/[0.07] px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
                    {countLabel}
                  </span>
                </div>
                {renderRows(true)}
                {renderFooter()}
              </div>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => setOpen(false)}
                className="ios-sheet-in ios-press mt-2 h-[52px] w-full rounded-[20px] ios-glass-popover border border-white/[0.1] text-[16px] font-semibold tracking-[-0.015em] text-[#0A84FF] active:bg-white/[0.08] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
