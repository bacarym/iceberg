import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
  SourceItem,
} from "@/types";
import { callGemini } from "@/lib/gemini-client";

async function callGeminiJSON<T>(prompt: string, maxTokens = 6000): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");

  // Disable thinking budget for structured JSON generation. Gemini 2.5-flash
  // otherwise burns thousands of tokens in internal reasoning before producing
  // output, causing truncated JSON well below maxOutputTokens.
  let raw = "";
  try {
    raw = await callGemini({
      apiKey,
      prompt,
      maxOutputTokens: maxTokens,
      temperature: 0.4,
      responseMimeType: "application/json",
      thinkingBudget: 0,
    });
  } catch (err) {
    console.error("[synthesizer] Gemini call failed (attempt 1):", err);
  }

  const parsed = parseStrictJSON<T>(raw);
  if (parsed) return parsed;

  // Retry with strict-hint, even more tokens, and still no thinking.
  try {
    raw = await callGemini({
      apiKey,
      prompt,
      maxOutputTokens: maxTokens * 2,
      temperature: 0.4,
      responseMimeType: "application/json",
      strictHint: true,
      thinkingBudget: 0,
    });
  } catch (err) {
    console.error("[synthesizer] Gemini call failed (retry):", err);
    return null;
  }

  return parseStrictJSON<T>(raw);
}

function parseStrictJSON<T>(raw: string): T | null {
  if (!raw) return null;
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  try {
    return JSON.parse(clean) as T;
  } catch (err) {
    console.error("[synthesizer] JSON parse failed:", (err as Error).message, "— raw:", clean.slice(0, 200));
    return null;
  }
}

function truncateItems(items: SourceItem[], perItemMax = 500, totalMax = 15): SourceItem[] {
  return items.slice(0, totalMax).map((i) => ({
    ...i,
    content:
      i.content.length > perItemMax
        ? i.content.slice(0, perItemMax) + " …[truncated]"
        : i.content,
  }));
}

export async function analyzeAgent(
  agent: PlannedAgent,
  items: SourceItem[],
): Promise<AgentRunResult["analysis"] | undefined> {
  if (items.length === 0) return undefined;
  const sample = truncateItems(items);

  const prompt = `You are an analyst. Summarize the user pain points and patterns from these ${sample.length} items.

TOPIC FOCUS: "${agent.focus}"
QUERY: "${agent.query}"

ITEMS (JSON array):
${JSON.stringify(sample, null, 2)}

LANGUAGE: Detect the language of TOPIC FOCUS and QUERY above. If they are in French, write all string fields below (keyProblems, userQuotes.text, patterns, summary) in French. If English, English. Match the user's language. User-quoted text should be preserved verbatim from the source.

Return STRICT JSON only:
{
  "keyProblems": ["..."],
  "userQuotes": [ { "text": "...", "url": "...", "author": "optional" } ],
  "patterns": ["..."],
  "intensity": 1-10,
  "summary": "1-2 sentences"
}`;

  const json = await callGeminiJSON<AgentRunResult["analysis"]>(prompt, 4000);
  return json ?? undefined;
}

export async function synthesize(run: ResearchRun): Promise<ResearchReport> {
  const doneAgents = run.agents.filter((a) => a.status === "done" && a.result);
  const totalItems = doneAgents.reduce((n, a) => n + (a.result?.itemsCount ?? 0), 0);
  const totalTimeMs = doneAgents.reduce((n, a) => n + (a.result?.durationMs ?? 0), 0);

  const analyses = doneAgents.map((a) => ({
    agentId: a.id,
    agentName: a.name,
    sourceId: a.sourceId,
    focus: a.focus,
    analysis: a.result?.analysis,
    sampleItems: truncateItems(a.result?.items ?? [], 300, 5),
  }));

  const prompt = `You are a research synthesizer. Merge findings from ${doneAgents.length} agent analyses into a single structured report.

TOPIC: "${run.topic}"
AGENT ANALYSES (JSON):
${JSON.stringify(analyses, null, 2)}

LANGUAGE: Detect the language of TOPIC above. If in French, write all natural-language fields (title, insights, topProblems.problem, topProblems.evidence) in French. If English, English. Match the user's language so the entire report stays consistent with how the user phrased their problem. Preserve user quotes verbatim from the source.

Return STRICT JSON only:
{
  "title": "concise, catchy report title",
  "insights": ["3-6 high-level insights"],
  "topProblems": [
    {
      "problem": "...",
      "intensity": 1-10,
      "mentions": <number>,
      "evidence": "1-2 sentences",
      "quote": "representative user quote (optional)",
      "citedAgentIds": ["agent ids that support this"],
      "citedUrls": ["source urls"]
    }
  ]
}`;

  const json = await callGeminiJSON<{
    title?: string;
    insights?: string[];
    topProblems?: ResearchReport["topProblems"];
  }>(prompt, 8000);

  const title = json?.title ?? run.topic;
  const insights = json?.insights ?? [];
  const topProblems = json?.topProblems ?? [];

  return {
    report: buildMarkdown(title, insights, topProblems, doneAgents),
    title,
    agents: doneAgents.map((a) => ({
      name: a.name,
      emoji: a.emoji,
      sourcesCount: a.result?.itemsCount ?? 0,
      analysis: a.result?.analysis
        ? { intensity: a.result.analysis.intensity, summary: a.result.analysis.summary }
        : undefined,
    })),
    insights,
    topProblems,
    stats: {
      totalSources: totalItems,
      totalTimeMs,
      agentCount: doneAgents.length,
    },
    completedAt: new Date(),
  };
}

function buildMarkdown(
  title: string,
  insights: string[],
  topProblems: ResearchReport["topProblems"],
  doneAgents: PlannedAgent[],
): string {
  const lines: string[] = [];
  lines.push(`# ${title}\n`);
  lines.push(`Synthesized from ${doneAgents.length} agents.\n`);
  if (insights.length > 0) {
    lines.push(`## Key insights\n`);
    for (const i of insights) lines.push(`- ${i}`);
    lines.push("");
  }
  if (topProblems.length > 0) {
    lines.push(`## Top problems\n`);
    for (const p of topProblems) {
      lines.push(`### ${p.problem} (intensity ${p.intensity}/10, ${p.mentions} mentions)`);
      lines.push(p.evidence);
      if (p.quote) lines.push(`> ${p.quote}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}
