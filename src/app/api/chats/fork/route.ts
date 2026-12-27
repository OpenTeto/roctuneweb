import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  APPWRITE_TABLES,
  extractBearerJwt,
  qEqual,
  qLessThanEqual,
  qOrderAsc,
  serverCreateRow,
  serverDeleteRowsByIds,
  serverGetRow,
  serverListAllRows,
  userRowPermissions,
  verifyAppwriteJwt,
} from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";

interface ForkChatBody {
  sourceChatId?: unknown;
  maxOrderIndex?: unknown;
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function clampInt(val: number, min: number, max: number, fallback: number): number {
  return Math.round(clampNum(val, min, max, fallback));
}

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.slice(0, maxLen);
}

function parseSwipesJson(raw: unknown): string[] {
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const list = parsed.filter((s): s is string => typeof s === "string").slice(-30);
        return list.length > 0 ? list.map((s) => s || " ") : [" "];
      }
    } catch {
      return [raw];
    }
  }
  return [" "];
}

function makeId(): string {
  return crypto.randomUUID();
}

export async function POST(req: NextRequest) {
  const jwt = extractBearerJwt(req);
  if (!jwt) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let uid: string;
  try {
    uid = await verifyAppwriteJwt(jwt);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: ForkChatBody;
  try {
    body = (await req.json()) as ForkChatBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const sourceChatId =
    typeof body.sourceChatId === "string" ? body.sourceChatId.trim() : "";
  const maxOrderIndex =
    typeof body.maxOrderIndex === "number" && Number.isFinite(body.maxOrderIndex)
      ? Math.max(0, Math.round(body.maxOrderIndex))
      : null;

  if (!sourceChatId || maxOrderIndex === null) {
    return NextResponse.json(
      { error: "sourceChatId and maxOrderIndex are required" },
      { status: 400 }
    );
  }

  let newChatId: string | null = null;
  const createdMsgIds: string[] = [];
  const createdMemIds: string[] = [];

  try {
    const sourceChat = await serverGetRow(APPWRITE_TABLES.chats, sourceChatId);
    if (!sourceChat) {
      return NextResponse.json({ error: "Source chat not found" }, { status: 404 });
    }
    if (sourceChat.userId !== uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [rawMsgs, rawMems] = await Promise.all([
      serverListAllRows(APPWRITE_TABLES.messages, [
        qEqual("userId", uid),
        qEqual("chatId", sourceChatId),
        qLessThanEqual("orderIndex", maxOrderIndex),
        qOrderAsc("orderIndex"),
      ]),
      serverListAllRows(APPWRITE_TABLES.memories, [
        qEqual("userId", uid),
        qEqual("chatId", sourceChatId),
      ]),
    ]);

    rawMsgs.sort((a, b) => {
      const oa = Number(a.orderIndex) || 0;
      const ob = Number(b.orderIndex) || 0;
      if (oa !== ob) return oa - ob;
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    });

    const sourceSummaryCutoff =
      typeof sourceChat.summaryUpToOrder === "number"
        ? sourceChat.summaryUpToOrder
        : Number(sourceChat.summaryUpToOrder ?? -1);
    let forkedSummaryUpToOrder = -1;
    if (Number.isFinite(sourceSummaryCutoff) && sourceSummaryCutoff >= 0) {
      for (let i = rawMsgs.length - 1; i >= 0; i--) {
        if ((Number(rawMsgs[i].orderIndex) || 0) <= sourceSummaryCutoff) {
          forkedSummaryUpToOrder = i;
          break;
        }
      }
    }

    const lastMsg = rawMsgs[rawMsgs.length - 1];
    let preview = "";
    if (lastMsg) {
      const swipes = parseSwipesJson(lastMsg.swipesJson);
      const idx = clampInt(Number(lastMsg.activeSwipeIndex), 0, Math.max(0, swipes.length - 1), 0);
      preview = (swipes[idx] ?? "").trim();
    }

    newChatId = makeId();
    const now = Date.now();
    const perms = userRowPermissions(uid);

    await serverCreateRow(
      APPWRITE_TABLES.chats,
      newChatId,
      {
        userId: uid,
        characterId: clampStr(sourceChat.characterId, 128),
        characterName: clampStr(sourceChat.characterName, 120, "Character"),
        title: clampStr(`${clampStr(sourceChat.title, 150, "Chat")} (Fork)`, 160),
        memorySummary: clampStr(sourceChat.memorySummary, 12000),
        summaryUpToOrder: forkedSummaryUpToOrder,
        authorsNote: clampStr(sourceChat.authorsNote, 2000),
        liveState: clampStr(sourceChat.liveState, 4000),
        styleOverride: clampStr(sourceChat.styleOverride, 32, "INHERIT"),
        useSamplerOverride: Boolean(sourceChat.useSamplerOverride),
        temperatureOverride: clampNum(
          sourceChat.temperatureOverride == null ? NaN : Number(sourceChat.temperatureOverride),
          0,
          2.5,
          1.0
        ),
        topPOverride: clampNum(
          sourceChat.topPOverride == null ? NaN : Number(sourceChat.topPOverride),
          0,
          1,
          0.95
        ),
        minPOverride: clampNum(
          sourceChat.minPOverride == null ? NaN : Number(sourceChat.minPOverride),
          0,
          1,
          0.08
        ),
        repetitionPenaltyOverride: clampNum(
          sourceChat.repetitionPenaltyOverride == null
            ? NaN
            : Number(sourceChat.repetitionPenaltyOverride),
          0.8,
          2.0,
          1.0
        ),
        maxTokensOverride: clampInt(
          sourceChat.maxTokensOverride == null ? NaN : Number(sourceChat.maxTokensOverride),
          16,
          16384,
          800
        ),
        lastMessagePreview: clampStr(preview, 300),
        createdAt: now,
        updatedAt: now,
      },
      perms
    );

    const CHUNK = 15;
    for (let i = 0; i < rawMsgs.length; i += CHUNK) {
      const slice = rawMsgs.slice(i, i + CHUNK);
      await Promise.all(
        slice.map(async (m, offset) => {
          const idx = i + offset;
          const msgId = makeId();
          const swipes = parseSwipesJson(m.swipesJson);
          const safeIdx = clampInt(
            Number(m.activeSwipeIndex),
            0,
            Math.max(0, swipes.length - 1),
            0
          );
          await serverCreateRow(
            APPWRITE_TABLES.messages,
            msgId,
            {
              userId: uid,
              chatId: newChatId,
              role: m.role === "USER" ? "USER" : "ASSISTANT",
              swipesJson: JSON.stringify(swipes),
              activeSwipeIndex: safeIdx,
              orderIndex: idx,
              createdAt: now + idx,
              updatedAt: now + idx,
            },
            perms
          );
          createdMsgIds.push(msgId);
        })
      );
    }

    const validMems = rawMems
      .map((mem) => ({
        text: clampStr(mem.text, 240).replace(/\r?\n/g, " ").trim(),
        source: mem.source === "AI" ? "AI" : "USER",
      }))
      .filter((mem) => mem.text.length > 0);

    for (let i = 0; i < validMems.length; i += CHUNK) {
      const slice = validMems.slice(i, i + CHUNK);
      await Promise.all(
        slice.map(async (mem, offset) => {
          const idx = i + offset;
          const memId = makeId();
          await serverCreateRow(
            APPWRITE_TABLES.memories,
            memId,
            {
              userId: uid,
              chatId: newChatId,
              text: mem.text,
              source: mem.source,
              createdAt: now + idx,
            },
            perms
          );
          createdMemIds.push(memId);
        })
      );
    }

    return NextResponse.json({
      newChatId,
      messageCount: rawMsgs.length,
    });
  } catch (err) {
    // Roll back partial fork so no half-forked chat is left behind
    if (newChatId) {
      await Promise.allSettled([
        serverDeleteRowsByIds(APPWRITE_TABLES.chats, [newChatId], 1),
        serverDeleteRowsByIds(APPWRITE_TABLES.messages, createdMsgIds, 15),
        serverDeleteRowsByIds(APPWRITE_TABLES.memories, createdMemIds, 15),
      ]);
    }
    const message = err instanceof Error ? err.message : "Failed to fork chat";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
