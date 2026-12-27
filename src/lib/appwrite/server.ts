import { APPWRITE_TABLES } from "@/lib/appwrite/tables";

export interface ServerRow {
  $id: string;
  [key: string]: unknown;
}

function getConfig() {
  const endpoint = (process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT || "").trim().replace(/\/+$/, "");
  const projectId = (process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "").trim();
  const databaseId = (process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID || "rocturne").trim();
  const apiKey = (process.env.APPWRITE_API_KEY || "").trim();
  if (!endpoint || !projectId || !apiKey) {
    throw new Error("Server Appwrite configuration is missing.");
  }
  return { endpoint, projectId, databaseId, apiKey };
}

function adminHeaders(cfg: { projectId: string; apiKey: string }): Record<string, string> {
  return {
    "X-Appwrite-Project": cfg.projectId,
    "X-Appwrite-Key": cfg.apiKey,
    "Content-Type": "application/json",
  };
}

export async function verifyAppwriteJwtUser(
  jwt: string
): Promise<{ uid: string; email: string | null }> {
  const cfg = getConfig();
  const res = await fetch(`${cfg.endpoint}/account`, {
    method: "GET",
    headers: {
      "X-Appwrite-Project": cfg.projectId,
      "X-Appwrite-JWT": jwt,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const err = new Error("Unauthorized");
    (err as Error & { status?: number }).status = 401;
    throw err;
  }
  const user = (await res.json()) as { $id?: string; email?: string };
  if (!user.$id) {
    const err = new Error("Unauthorized");
    (err as Error & { status?: number }).status = 401;
    throw err;
  }
  return {
    uid: user.$id,
    email:
      typeof user.email === "string" && user.email.trim().includes("@")
        ? user.email.trim()
        : null,
  };
}

export async function verifyAppwriteJwt(jwt: string): Promise<string> {
  const user = await verifyAppwriteJwtUser(jwt);
  return user.uid;
}

export function extractBearerJwt(req: Request): string | null {
  const header = req.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function userRowPermissions(uid: string): string[] {
  return [
    `read("user:${uid}")`,
    `update("user:${uid}")`,
    `delete("user:${uid}")`,
  ];
}

export function qEqual(attribute: string, value: string | number): string {
  return JSON.stringify({ method: "equal", attribute, values: [value] });
}

export function qLessThanEqual(attribute: string, value: number): string {
  return JSON.stringify({ method: "lessThanEqual", attribute, values: [value] });
}

export function qOrderAsc(attribute: string): string {
  return JSON.stringify({ method: "orderAsc", attribute });
}

function qLimit(value: number): string {
  return JSON.stringify({ method: "limit", values: [value] });
}

function qCursorAfter(id: string): string {
  return JSON.stringify({ method: "cursorAfter", values: [id] });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastErr: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 200 * (i + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Appwrite request failed");
}

export async function serverGetRow(
  tableId: string,
  rowId: string
): Promise<ServerRow | null> {
  const cfg = getConfig();
  const res = await fetchWithRetry(
    `${cfg.endpoint}/tablesdb/${cfg.databaseId}/tables/${tableId}/rows/${encodeURIComponent(rowId)}`,
    { method: "GET", headers: adminHeaders(cfg), cache: "no-store" }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Appwrite getRow ${tableId}/${rowId} failed (${res.status})`);
  }
  return (await res.json()) as ServerRow;
}

export async function serverListAllRows(
  tableId: string,
  baseQueries: string[]
): Promise<ServerRow[]> {
  const cfg = getConfig();
  const headers = adminHeaders(cfg);
  const all: ServerRow[] = [];
  let cursor: string | null = null;

  while (true) {
    const queries = [...baseQueries, qLimit(100)];
    if (cursor) queries.push(qCursorAfter(cursor));
    const qs = queries.map((q) => `queries[]=${encodeURIComponent(q)}`).join("&");
    const res = await fetchWithRetry(
      `${cfg.endpoint}/tablesdb/${cfg.databaseId}/tables/${tableId}/rows?${qs}`,
      { method: "GET", headers, cache: "no-store" }
    );
    if (!res.ok) {
      throw new Error(`Appwrite listRows ${tableId} failed (${res.status})`);
    }
    const json = (await res.json()) as { rows?: ServerRow[] };
    const rows = Array.isArray(json.rows) ? json.rows : [];
    all.push(...rows);
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1].$id;
  }

  return all;
}

export async function serverCreateRow(
  tableId: string,
  rowId: string,
  data: Record<string, unknown>,
  permissions: string[]
): Promise<ServerRow> {
  const cfg = getConfig();
  const res = await fetchWithRetry(
    `${cfg.endpoint}/tablesdb/${cfg.databaseId}/tables/${tableId}/rows`,
    {
      method: "POST",
      headers: adminHeaders(cfg),
      body: JSON.stringify({ rowId, data, permissions }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Appwrite createRow ${tableId} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return (await res.json()) as ServerRow;
}

export async function serverUpdateRow(
  tableId: string,
  rowId: string,
  data: Record<string, unknown>
): Promise<ServerRow> {
  const cfg = getConfig();
  const res = await fetchWithRetry(
    `${cfg.endpoint}/tablesdb/${cfg.databaseId}/tables/${tableId}/rows/${encodeURIComponent(rowId)}`,
    {
      method: "PATCH",
      headers: adminHeaders(cfg),
      body: JSON.stringify({ data }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Appwrite updateRow ${tableId}/${rowId} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return (await res.json()) as ServerRow;
}

/**
 * Deletes rows strictly by EXPLICIT rowId (never calls DELETE .../rows without a rowId).
 */
export async function serverDeleteRowsByIds(
  tableId: string,
  rowIds: string[],
  concurrency = 15
): Promise<void> {
  const cfg = getConfig();
  const headers = adminHeaders(cfg);
  const safeIds = rowIds
    .filter((id) => typeof id === "string")
    .map((id) => id.trim())
    .filter((id) => id.length > 0 && !id.includes("/") && !id.includes("?"));
  for (let i = 0; i < safeIds.length; i += concurrency) {
    const chunk = safeIds.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (rowId) => {
        const res = await fetchWithRetry(
          `${cfg.endpoint}/tablesdb/${cfg.databaseId}/tables/${tableId}/rows/${encodeURIComponent(rowId)}`,
          { method: "DELETE", headers }
        );
        if (!res.ok && res.status !== 404) {
          throw new Error(`Appwrite deleteRow ${tableId}/${rowId} failed (${res.status})`);
        }
      })
    );
  }
}

export { APPWRITE_TABLES };
