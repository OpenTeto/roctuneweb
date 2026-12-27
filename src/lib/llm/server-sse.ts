export async function readUpstreamSSEText(upstream: Response): Promise<string> {
  if (!upstream.body) {
    throw new Error("Empty upstream response stream.");
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let accumulated = "";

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
          return accumulated;
        }

        try {
          const json = JSON.parse(payload);
          const delta: string =
            json?.choices?.[0]?.delta?.content ??
            json?.choices?.[0]?.message?.content ??
            json?.choices?.[0]?.text ??
            "";
          if (delta) {
            accumulated += delta;
          }
        } catch {
          // Ignore partial or non-JSON keepalive lines
        }
      }
    }
  } catch (err) {
    if (accumulated.trim().length > 0) {
      return accumulated;
    }
    throw err;
  }

  return accumulated;
}
