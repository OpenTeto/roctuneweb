import { NextRequest, NextResponse } from "next/server";
import {
  APPWRITE_TABLES,
  extractBearerJwt,
  qEqual,
  serverDeleteRowsByIds,
  serverGetRow,
  serverListAllRows,
  verifyAppwriteJwt,
} from "@/lib/appwrite/server";

export const dynamic = "force-dynamic";

interface DeleteChatsBody {
  chatIds?: unknown;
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

  let body: DeleteChatsBody;
  try {
    body = (await req.json()) as DeleteChatsBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.chatIds)) {
    return NextResponse.json({ error: "chatIds array is required" }, { status: 400 });
  }

  const chatIds = Array.from(
    new Set(
      body.chatIds
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);

  if (chatIds.length === 0) {
    return NextResponse.json({ error: "chatIds must not be empty" }, { status: 400 });
  }

  try {
    let deletedCount = 0;

    for (const chatId of chatIds) {
      const chatRow = await serverGetRow(APPWRITE_TABLES.chats, chatId);
      if (chatRow && chatRow.userId !== uid) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      if (chatRow) {
        // Delete the parent chat row FIRST by explicit rowId so it vanishes immediately
        // and can never appear stuck or half-deleted in the sidebar.
        await serverDeleteRowsByIds(APPWRITE_TABLES.chats, [chatId], 1);
      }

      const [msgRows, memRows] = await Promise.all([
        serverListAllRows(APPWRITE_TABLES.messages, [
          qEqual("userId", uid),
          qEqual("chatId", chatId),
        ]),
        serverListAllRows(APPWRITE_TABLES.memories, [
          qEqual("userId", uid),
          qEqual("chatId", chatId),
        ]),
      ]);

      await Promise.all([
        serverDeleteRowsByIds(
          APPWRITE_TABLES.messages,
          msgRows.map((r) => r.$id),
          15
        ),
        serverDeleteRowsByIds(
          APPWRITE_TABLES.memories,
          memRows.map((r) => r.$id),
          15
        ),
      ]);

      if (chatRow || msgRows.length > 0 || memRows.length > 0) {
        deletedCount += 1;
      }
    }

    return NextResponse.json({ ok: true, deletedCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete chat";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
