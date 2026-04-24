export interface CallGeminiOptions {
  apiKey: string;
  prompt: string;
  strictHint?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  model?: string;
  responseMimeType?: string;
}

const DEFAULT_TEMPERATURE = 0.4;
const DEFAULT_MAX_OUTPUT_TOKENS = 4000;
const DEFAULT_RESPONSE_MIME_TYPE = "application/json";

const STRICT_HINT_PREFIX =
  "REPLY WITH ONLY VALID JSON AND NOTHING ELSE. NO PROSE. NO MARKDOWN FENCES.\n\n";

/**
 * Shared wrapper around Gemini's generateContent endpoint, used by the solution
 * routes (brief / scoping / scoping-refine). Centralizes the strict-hint prefix,
 * the URL shape, and the error format so the three routes stay consistent.
 */
export async function callGemini(opts: CallGeminiOptions): Promise<string> {
  const {
    apiKey,
    prompt,
    strictHint = false,
    temperature = DEFAULT_TEMPERATURE,
    maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
    model = process.env.GEMINI_MODEL || "gemini-2.0-flash",
    responseMimeType = DEFAULT_RESPONSE_MIME_TYPE,
  } = opts;

  const finalPrompt = strictHint ? `${STRICT_HINT_PREFIX}${prompt}` : prompt;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: finalPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
        responseMimeType,
      },
    }),
  });

  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}
