export type AiProviderKind = "openai" | "gemini" | "ollama" | "mock";

export interface AiRuntimeConfig {
  provider: AiProviderKind;
  apiKey: string;
  baseUrl: string;
  model: string;
  isMock: boolean;
}

export function getAiConfig(): AiRuntimeConfig {
  const rawProvider = (process.env.AI_PROVIDER || "mock").toLowerCase() as AiProviderKind;
  const apiKey = process.env.AI_API_KEY || "";
  const mockFlag = process.env.MOCK_AI === "true";

  const isMock =
    mockFlag ||
    rawProvider === "mock" ||
    ((rawProvider === "openai" || rawProvider === "gemini") && !apiKey);

  return {
    provider: isMock ? "mock" : rawProvider,
    apiKey,
    baseUrl:
      process.env.AI_BASE_URL ||
      (rawProvider === "ollama" ? "http://localhost:11434/v1" : "https://api.openai.com/v1"),
    model:
      process.env.AI_MODEL ||
      (rawProvider === "gemini" ? "gemini-2.0-flash" : rawProvider === "ollama" ? "llama3.1" : "gpt-4o-mini"),
    isMock,
  };
}

/**
 * Provider-agnostic JSON completion caller supporting OpenAI-compatible endpoints, Ollama, and Gemini.
 */
export async function callLlmJson<T>(systemPrompt: string, userPrompt: string): Promise<T | null> {
  const cfg = getAiConfig();
  if (cfg.isMock) return null;

  try {
    if (cfg.provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cfg.model
      )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      return text ? (JSON.parse(text) as T) : null;
    }

    // OpenAI-compatible & Ollama
    const endpoint = `${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    return content ? (JSON.parse(content) as T) : null;
  } catch {
    return null;
  }
}
