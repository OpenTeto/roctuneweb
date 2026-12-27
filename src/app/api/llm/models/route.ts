import { NextResponse } from "next/server";
import { LLM_CONFIG } from "@/lib/llm/config";
import { getOpenRouterApiKey } from "@/lib/llm/server-config";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const apiKey = getOpenRouterApiKey();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  try {
    const response = await fetch(`${LLM_CONFIG.baseUrl}/models`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return NextResponse.json(
        {
          online: false,
          latencyMs,
          modelId: LLM_CONFIG.modelId,
          baseUrl: LLM_CONFIG.baseUrl,
          models: [],
          checkedAt: new Date().toISOString(),
          error: `HTTP ${response.status}: ${text.slice(0, 300)}`,
        },
        { status: 200 }
      );
    }

    const json = await response.json();
    const dataList = Array.isArray(json?.data) ? json.data : [];
    const models = dataList.map((item: Record<string, unknown>) => ({
      id: typeof item.id === "string" ? item.id : String(item.id ?? "unknown"),
      ownedBy: typeof item.owned_by === "string" ? item.owned_by : undefined,
      meta: item.meta && typeof item.meta === "object" ? item.meta : undefined,
    }));

    const activeModelPresent = models.some(
      (m: { id: string }) => m.id === LLM_CONFIG.modelId
    );

    return NextResponse.json({
      online: true,
      latencyMs,
      modelId: LLM_CONFIG.modelId,
      activeModelPresent,
      baseUrl: LLM_CONFIG.baseUrl,
      models,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : "Connection failed";
    return NextResponse.json(
      {
        online: false,
        latencyMs,
        modelId: LLM_CONFIG.modelId,
        baseUrl: LLM_CONFIG.baseUrl,
        models: [],
        checkedAt: new Date().toISOString(),
        error: message,
      },
      { status: 200 }
    );
  }
}
