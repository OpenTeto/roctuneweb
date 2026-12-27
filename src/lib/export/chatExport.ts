import { ChatMessage } from "@/lib/appwrite/schema";
import { getSpeakerColorTheme } from "@/lib/chat/speakerColors";
import { splitIntoChatSegments } from "@/lib/llm/config";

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
  id: string;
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

function getActiveContent(msg: ChatMessage): string {
  return (msg.swipes[msg.activeSwipeIndex] ?? msg.swipes[0] ?? "").trim();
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
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeMessages(payload: ChatExportPayload): NormalizedExportMessage[] {
  const charName = payload.characterName.trim() || "Character";
  const userName = payload.userName.trim() || "User";
  return payload.messages
    .map((msg) => {
      const content = getActiveContent(msg);
      if (!content) return null;
      return {
        id: msg.id,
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
  messages: NormalizedExportMessage[]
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
      const label = ts ? `[${m.speaker} · ${ts}]` : `[${m.speaker}]`;
      return `${label}\n${m.content}`;
    })
    .join("\n\n");

  return `${header}${body}\n`;
}

function buildMarkdown(
  title: string,
  characterName: string,
  userName: string,
  exportedLabel: string,
  messages: NormalizedExportMessage[]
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
      const meta = ts ? ` *(${ts})*` : "";
      return `### ${m.speaker}${meta}\n\n${m.content}`;
    })
    .join("\n\n---\n\n");

  return `${header}${body}\n`;
}

function formatInlineDialogueHtml(text: string): string {
  const escaped = escapeHtml(text).replace(/\n/g, "<br>");
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, '<strong class="dlg-em">$1</strong>');
}

function buildHtml(
  title: string,
  characterName: string,
  userName: string,
  exportedLabel: string,
  messages: NormalizedExportMessage[]
): string {
  const safeTitle = escapeHtml(title);
  const safeChar = escapeHtml(characterName);
  const safeUser = escapeHtml(userName);
  const safeExported = escapeHtml(exportedLabel);

  const messageBlocks = messages
    .map((m) => {
      const isUser = m.role === "USER";
      const safeSpeaker = escapeHtml(m.speaker);
      const ts = formatTimestamp(m.createdAt);
      const safeTs = ts ? `<span class="ts">${escapeHtml(ts)}</span>` : "";

      const segments = splitIntoChatSegments(m.content, isUser, {
        mainCharacterName: characterName,
      });
      const renderedSegments =
        segments.length > 0
          ? segments
              .map((seg, sIdx) => {
                const escaped = escapeHtml(seg.text).replace(/\n/g, "<br>");
                if (seg.kind === "dialogue") {
                  const formatted = formatInlineDialogueHtml(seg.text);
                  if (!isUser && seg.speaker) {
                    const prev = sIdx > 0 ? segments[sIdx - 1] : null;
                    const isSameAsPrevSpeaker =
                      prev?.kind === "dialogue" &&
                      Boolean(prev.speaker) &&
                      prev.speaker!.toLowerCase() === seg.speaker.toLowerCase();
                    const theme = getSpeakerColorTheme(seg.speaker);
                    const labelHtml = isSameAsPrevSpeaker
                      ? ""
                      : `<div class="npc-speaker" style="color:${theme.nameHex}">${escapeHtml(seg.speaker)}</div>`;
                    return `${labelHtml}<div class="bubble bubble-npc" style="background:${theme.bubbleBgHex};border-color:${theme.bubbleBorderHex}">${formatted}</div>`;
                  }
                  return `<div class="bubble ${isUser ? "bubble-user" : "bubble-char"}">${formatted}</div>`;
                }
                return `<p class="narration">${escaped}</p>`;
              })
              .join("\n          ")
          : `<div class="bubble ${isUser ? "bubble-user" : "bubble-char"}">${escapeHtml(m.content).replace(/\n/g, "<br>")}</div>`;

      return `      <article class="msg ${isUser ? "msg-user" : "msg-char"}">
        <div class="meta">
          <span class="speaker">${safeSpeaker}</span>${safeTs}
        </div>
        <div class="segments">
          ${renderedSegments}
        </div>
      </article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} · Norys</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #000000;
      --surface: #1C1C1E;
      --surface-elevated: #2C2C2E;
      --border: rgba(255, 255, 255, 0.1);
      --text: #FFFFFF;
      --text-secondary: #AEAEB2;
      --text-muted: #8E8E93;
      --accent: #0A84FF;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      line-height: 1.5;
    }
    .page {
      max-width: 760px;
      margin: 0 auto;
      padding: 32px 20px 64px;
    }
    header {
      padding: 20px 22px;
      margin-bottom: 28px;
      border-radius: 20px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    header h1 {
      margin: 0 0 8px;
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text);
    }
    .header-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .header-meta strong {
      color: var(--text-secondary);
      font-weight: 500;
    }
    .feed {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .msg {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .msg-user { align-items: flex-end; }
    .msg-char { align-items: flex-start; }
    .meta {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding: 0 4px;
      font-size: 11.5px;
    }
    .speaker {
      font-weight: 600;
      color: var(--text-secondary);
    }
    .ts {
      color: var(--text-muted);
    }
    .segments {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-width: min(86%, 580px);
    }
    .msg-user .segments { align-items: flex-end; }
    .msg-char .segments { align-items: flex-start; }
    .bubble {
      padding: 10px 14px;
      border-radius: 18px;
      font-size: 14.5px;
      line-height: 1.5;
      word-break: break-word;
    }
    .bubble-char {
      background: var(--surface);
      color: var(--text);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-bottom-left-radius: 6px;
    }
    .npc-speaker {
      margin-top: 6px;
      padding: 0 4px;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.01em;
    }
    .bubble-npc {
      background: #29242E;
      color: var(--text);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 18px;
      border-bottom-left-radius: 6px;
    }
    .dlg-em {
      font-style: normal;
      font-weight: 600;
    }
    .bubble-user {
      background: var(--accent);
      color: #FFFFFF;
      border-bottom-right-radius: 6px;
    }
    .narration {
      margin: 0;
      padding: 2px 6px;
      font-size: 14px;
      font-style: italic;
      color: var(--text-secondary);
      line-height: 1.55;
      word-break: break-word;
    }
    footer {
      margin-top: 40px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      text-align: center;
      font-size: 11.5px;
      color: var(--text-muted);
    }
    @media print {
      :root {
        color-scheme: light;
        --bg: #FFFFFF;
        --surface: #F2F2F7;
        --border: rgba(0, 0, 0, 0.12);
        --text: #000000;
        --text-secondary: #3C3C43;
        --text-muted: #6E6E73;
      }
      body { background: #FFFFFF; color: #000000; }
      .page { padding: 16px 0; }
      .bubble-char { border-color: rgba(0, 0, 0, 0.08); }
      .bubble-npc { background: #F4F4F6; border-color: rgba(0, 0, 0, 0.1); }
      .bubble-user { background: #007AFF; color: #FFFFFF; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .msg { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header>
      <h1>${safeTitle}</h1>
      <div class="header-meta">
        <span><strong>Character:</strong> ${safeChar}</span>
        <span><strong>User:</strong> ${safeUser}</span>
        <span><strong>Messages:</strong> ${messages.length}</span>
        <span><strong>Exported:</strong> ${safeExported}</span>
      </div>
    </header>
    <section class="feed">
${messageBlocks}
    </section>
    <footer>Exported locally from Norys · ${safeExported}</footer>
  </main>
</body>
</html>
`;
}

export function buildChatExport(
  format: ChatExportFormat,
  payload: ChatExportPayload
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
      mimeType: "text/html;charset=utf-8",
      extension: "html",
      messageCount: normalized.length,
    };
  }

  if (format === "md") {
    return {
      filename: `${safeBase}.md`,
      content: buildMarkdown(title, characterName, userName, exportedLabel, normalized),
      mimeType: "text/markdown;charset=utf-8",
      extension: "md",
      messageCount: normalized.length,
    };
  }

  return {
    filename: `${safeBase}.txt`,
    content: buildTxt(title, characterName, userName, exportedLabel, normalized),
    mimeType: "text/plain;charset=utf-8",
    extension: "txt",
    messageCount: normalized.length,
  };
}

export function triggerBrowserDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
