import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
  SourceItem,
} from "@/types";

async function callGeminiJSON<T>(prompt: string, maxTokens = 2048): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  const model = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Gemini call failed (${res.status})`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = (data.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim();
  let clean = raw;
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  try {
    return JSON.parse(clean) as T;
  } catch {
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

Return STRICT JSON only:
{
  "keyProblems": ["..."],
  "userQuotes": [ { "text": "...", "url": "...", "author": "optional" } ],
  "patterns": ["..."],
  "intensity": 1-10,
  "summary": "1-2 sentences"
}`;

  const json = await callGeminiJSON<AgentRunResult["analysis"]>(prompt, 1500);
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
  }>(prompt, 2500);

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
