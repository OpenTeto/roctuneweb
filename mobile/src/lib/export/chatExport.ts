import type { ChatMessage } from "../schema";

/**
 * Mobile mirror of web `src/lib/export/chatExport.ts` (round 16).
 * Same formats, same file naming: `${title}-${character}-${YYYY-MM-DD}.{ext}`.
 */
export type ChatExportFormat = "html" | "md" | "txt";

export interface ChatExportPayload {
  chatTitle: string;
  characterName: string;
  userName: string;
  messages: ChatMessage[];
  exportedAt?: Date;
}

export interface ChatExportResult {
  filename: string;
  content: string;
  mimeType: string;
  extension: ChatExportFormat;
  messageCount: number;
}

interface NormalizedExportMessage {
  role: "USER" | "ASSISTANT";
  speaker: string;
  content: string;
  createdAt: number;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeFilename(base: string): string {
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72);
  return cleaned || "norys-chat";
}

function formatTimestamp(ms: number): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatDateTag(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

function normalizeMessages(payload: ChatExportPayload): NormalizedExportMessage[] {
  const charName = payload.characterName.trim() || "Character";
  const userName = payload.userName.trim() || "User";
  return payload.messages
    .map((msg) => {
      const content = (msg.swipes[msg.activeSwipeIndex] ?? msg.swipes[0] ?? "").trim();
      if (!content) return null;
      return {
        role: msg.role,
        speaker: msg.role === "USER" ? userName : charName,
        content,
        createdAt: msg.createdAt,
      };
    })
    .filter((m): m is NormalizedExportMessage => m !== null);
}

function buildTxt(
  title: string,
  characterName: string,
  userName: string,
  exportedLabel: string,
  messages: NormalizedExportMessage[],
): string {
  const header = [
    title,
    `Character: ${characterName}`,
    `User: ${userName}`,
    `Messages: ${messages.length}`,
    `Exported: ${exportedLabel}`,
    "----------------------------------------",
    "",
  ].join("\n");
  const body = messages
    .map((m) => {
      const ts = formatTimestamp(m.createdAt);
      return `${ts ? `[${m.speaker} · ${ts}]` : `[${m.speaker}]`}\n${m.content}`;
    })
    .join("\n\n");
  return `${header}${body}\n`;
}

function buildMarkdown(
  title: string,
  characterName: string,
  userName: string,
  exportedLabel: string,
  messages: NormalizedExportMessage[],
): string {
  const header = [
    `# ${title}`,
    "",
    `> **Character:** ${characterName} · **User:** ${userName} · **Messages:** ${messages.length} · **Exported:** ${exportedLabel}`,
    "",
    "---",
    "",
  ].join("\n");
  const body = messages
    .map((m) => {
      const ts = formatTimestamp(m.createdAt);
      return `### ${m.speaker}${ts ? ` · ${ts}` : ""}\n\n${m.content}`;
    })
    .join("\n\n");
  return `${header}${body}\n`;
}

function buildHtml(
  title: string,
  characterName: string,
  userName: string,
  exportedLabel: string,
  messages: NormalizedExportMessage[],
): string {
  const safeTitle = escapeHtml(title);
  const blocks = messages
    .map((m) => {
      const ts = formatTimestamp(m.createdAt);
      return `<article><div class="meta"><strong>${escapeHtml(m.speaker)}</strong>${
        ts ? ` <span>${escapeHtml(ts)}</span>` : ""
      }</div><p>${escapeHtml(m.content)}</p></article>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title>
<style>
body{font:16px system-ui;-webkit-text-size-adjust:100%;max-width:760px;margin:2rem auto;padding:0 1rem;background:#000;color:#EBEBF5}
h1{font-size:22px;margin:0 0 .5rem}
.header-meta{display:flex;flex-wrap:wrap;gap:.75rem;color:#8E8E93;font-size:13px;margin-bottom:1.5rem}
article{padding:1rem;margin:1rem 0;background:#1C1C1E;border-radius:14px;white-space:pre-wrap;line-height:1.55}
.meta{color:#8E8E93;font-size:12px;margin-bottom:.35rem}
footer{color:#8E8E93;font-size:12px;margin-top:2rem;text-align:center}
</style></head>
<body><main class="page">
<header><h1>${safeTitle}</h1>
<div class="header-meta"><span><strong>Character:</strong> ${escapeHtml(characterName)}</span><span><strong>User:</strong> ${escapeHtml(userName)}</span><span><strong>Messages:</strong> ${messages.length}</span><span><strong>Exported:</strong> ${escapeHtml(exportedLabel)}</span></div></header>
<section class="feed">
${blocks}
</section>
<footer>Exported locally from Norys · ${escapeHtml(exportedLabel)}</footer>
</main></body></html>
`;
}

export function buildChatExport(
  format: ChatExportFormat,
  payload: ChatExportPayload,
): ChatExportResult {
  const title = payload.chatTitle.trim() || "Chat";
  const characterName = payload.characterName.trim() || "Character";
  const userName = payload.userName.trim() || "User";
  const exportedAt = payload.exportedAt ?? new Date();
  const exportedLabel = formatTimestamp(exportedAt.getTime()) || exportedAt.toISOString();
  const normalized = normalizeMessages(payload);
  const safeBase = sanitizeFilename(`${title}-${characterName}-${formatDateTag(exportedAt)}`);
  if (format === "html") {
    return {
      filename: `${safeBase}.html`,
      content: buildHtml(title, characterName, userName, exportedLabel, normalized),
      mimeType: "text/html",
      extension: "html",
      messageCount: normalized.length,
    };
  }
  if (format === "md") {
    return {
      filename: `${safeBase}.md`,
      content: buildMarkdown(title, characterName, userName, exportedLabel, normalized),
      mimeType: "text/markdown",
      extension: "md",
      messageCount: normalized.length,
    };
  }
  return {
    filename: `${safeBase}.txt`,
    content: buildTxt(title, characterName, userName, exportedLabel, normalized),
    mimeType: "text/plain",
    extension: "txt",
    messageCount: normalized.length,
  };
}
