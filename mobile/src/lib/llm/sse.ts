/**
 * Port of web `src/lib/llm/sse.ts` — identical SSE parsing semantics, with
 * `performance.now()` guarded for Hermes (available globally on RN 0.88, but
 * fall back to Date.now if a runtime ever lacks it).
 */

export interface StreamResult {
  content: string;
  tokens: number;
  elapsedSeconds: number;
  tokensPerSec: number;
  aborted: boolean;
}

const now: () => number =
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? () => performance.now()
    : () => Date.now();

export async function consumeChatSSE(
  response: Response,
  onDelta: (accumulated: string, tokensPerSec: number, tokenCount: number) => void,
  shouldStop?: (accumulated: string) => string | null
): Promise<StreamResult> {
  if (!response.body) {
    throw new Error("Empty response stream from server.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const startedAt = now();

  let buffer = "";
  let accumulated = "";
  let chunkCount = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") {
          const elapsed = Math.max(0.05, (now() - startedAt) / 1000);
          const tokCount = Math.max(chunkCount, Math.ceil(accumulated.length / 4));
          const tps = tokCount / elapsed;
          onDelta(accumulated, tps, tokCount);
          return {
            content: accumulated,
            tokens: tokCount,
            elapsedSeconds: elapsed,
            tokensPerSec: tps,
            aborted: false,
          };
        }

        try {
          const json = JSON.parse(payload);
          const deltaText: string =
            json?.choices?.[0]?.delta?.content ??
            json?.choices?.[0]?.text ??
            "";
          if (deltaText) {
            accumulated += deltaText;
            chunkCount += 1;
            const elapsed = Math.max(0.05, (now() - startedAt) / 1000);
            const tokCount = Math.max(chunkCount, Math.ceil(accumulated.length / 4));
            const capped = shouldStop?.(accumulated);
            if (capped !== null && capped !== undefined) {
              accumulated = capped;
              onDelta(accumulated, tokCount / elapsed, tokCount);
              void reader.cancel().catch(() => {});
              return {
                content: accumulated,
                tokens: tokCount,
                elapsedSeconds: elapsed,
                tokensPerSec: tokCount / elapsed,
                aborted: false,
              };
            }
            onDelta(accumulated, tokCount / elapsed, tokCount);
          }
          const finishReason = json?.choices?.[0]?.finish_reason;
          if (finishReason === "stop" || finishReason === "length") {
            const elapsed = Math.max(0.05, (now() - startedAt) / 1000);
            const tokCount = Math.max(chunkCount, Math.ceil(accumulated.length / 4));
            onDelta(accumulated, tokCount / elapsed, tokCount);
            return {
              content: accumulated,
              tokens: tokCount,
              elapsedSeconds: elapsed,
              tokensPerSec: tokCount / elapsed,
              aborted: false,
            };
          }
        } catch {
          // Ignore partial or non-JSON keepalive lines
        }
      }
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    if (isAbort || accumulated.trim().length > 0) {
      const elapsed = Math.max(0.05, (now() - startedAt) / 1000);
      const tokCount = Math.max(chunkCount, Math.ceil(accumulated.length / 4));
      return {
        content: accumulated,
        tokens: tokCount,
        elapsedSeconds: elapsed,
        tokensPerSec: tokCount / elapsed,
        aborted: isAbort,
      };
    }
    throw err;
  }


  const elapsed = Math.max(0.05, (now() - startedAt) / 1000);
  const tokCount = Math.max(chunkCount, Math.ceil(accumulated.length / 4));
  return {
    content: accumulated,
    tokens: tokCount,
    elapsedSeconds: elapsed,
    tokensPerSec: tokCount / elapsed,
    aborted: false,
  };
}
