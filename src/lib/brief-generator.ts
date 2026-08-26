import type {
  Brief,
  MvpFeature,
  Persona,
  ProductSpec,
  ResearchProblem,
  ResearchReport,
  TechStackRecommendation,
  UserFlow,
} from "@/types";

export interface BuildBriefPromptInput {
  projectName: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;
}

function makeBriefId(): string {
  return `brief_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function summarizeResearch(report: ResearchReport | undefined): string {
  if (!report) return "No research report available.";
  const topProblems = (report.topProblems ?? [])
    .slice(0, 5)
    .map(
      (p, i) =>
        `${i + 1}. ${p.problem} (intensity ${p.intensity}/10, ${p.mentions} mentions)${p.quote ? ` — quote: "${p.quote}"` : ""}`,
    )
    .join("\n");
  const insights = (report.insights ?? []).slice(0, 5).map((i) => `- ${i}`).join("\n");
  return [
    `Research title: ${report.title}`,
    `Sources analyzed: ${report.stats?.totalSources ?? "n/a"}`,
    "",
    "Top problems:",
    topProblems || "(none)",
    "",
    "Key insights:",
    insights || "(none)",
  ].join("\n");
}

export function buildBriefPrompt(input: BuildBriefPromptInput): string {
  const { projectName, productSpec, selectedProblem, researchReport } = input;
  const selectedProblemBlock = selectedProblem
    ? `SELECTED PROBLEM (the primary problem the product solves):
- problem: ${selectedProblem.problem}
- intensity: ${selectedProblem.intensity}/10
- mentions: ${selectedProblem.mentions}
- evidence: ${selectedProblem.evidence}
${selectedProblem.quote ? `- quote: "${selectedProblem.quote}"` : ""}`
    : "No specific problem pre-selected (infer from research or product spec).";

  return `You are an expert product strategist writing a lean build brief for a startup founder.

PROJECT: ${projectName}

${selectedProblemBlock}

RESEARCH SUMMARY:
${summarizeResearch(researchReport)}

PRODUCT SPEC (5 levels of product design):

LEVEL 1 — Strategy
- Customer: ${productSpec.strategy.customer}
- Problem: ${productSpec.strategy.problem}
- Business model: ${productSpec.strategy.businessModel}
- Success metric: ${productSpec.strategy.successMetric}

LEVEL 2 — User Experience
- Trigger: ${productSpec.userExperience.trigger}
- Format: ${productSpec.userExperience.format}
- Tracking: ${productSpec.userExperience.tracking}

LEVEL 3 — Core Mechanics
- Flow: ${productSpec.coreMechanics.flow}
- Logic: ${productSpec.coreMechanics.logic}
- Inputs: ${productSpec.coreMechanics.inputs}

LEVEL 4 — Results & Trust
- Display: ${productSpec.resultsAndTrust.display}
- Trust elements: ${productSpec.resultsAndTrust.trustElements}
- Alternatives: ${productSpec.resultsAndTrust.alternatives}
- CTA: ${productSpec.resultsAndTrust.cta}

LEVEL 5 — Measurement
- Key metrics: ${productSpec.measurement.keyMetrics}
- Attribution: ${productSpec.measurement.attribution}
- ROI proof: ${productSpec.measurement.roiProof}

---

YOUR TASK: Produce a lean build brief as STRICT JSON matching this schema (no markdown, no prose, no code fences):

{
  "executiveSummary": "3-5 sentence pitch of the product, problem, solution, and key metric",
  "personas": [
    {
      "name": "short label (e.g. 'Crypto Newbie Nina')",
      "description": "1-2 sentences",
      "quote": "direct quote from research, or null when unavailable",
      "painPoints": ["specific pain 1", "specific pain 2"],
      "goals": ["what they want to achieve"]
    }
  ],
  "problemEvidence": {
    "problem": "one-sentence problem statement",
    "intensity": 1-10,
    "mentions": <number from research>,
    "quote": "representative user quote, or null when unavailable",
    "sources": <number of research sources>
  },
  "solutionOverview": "2-3 paragraphs narrative synthesis of the 5-level spec — how the solution works end to end",
  "mvpFeatures": [
    {
      "id": "slug-style-id",
      "title": "Feature name",
      "priority": "P0" | "P1" | "P2",
      "description": "1-2 sentences"
    }
  ],
  "userFlows": [
    { "name": "Flow name", "steps": ["step 1", "step 2", "..."] }
  ],
  "techStack": {
    "frontend": "e.g. Next.js + React",
    "backend": "e.g. Next.js API routes or dedicated Node service",
    "database": "e.g. Postgres",
    "hosting": "e.g. Vercel",
    "thirdPartyApis": ["Stripe", "Sentry"],
    "reasoning": "1-2 sentences on why this stack fits"
  }
}

CONSTRAINTS:
- Include every property shown above. Use null for nullable quotes; never omit them.
- 1 to 3 personas, grounded in research quotes when available.
- 4-8 MVP features total with at least 3 P0, 1-2 P1, 0-2 P2.
- 1-3 user flows covering the core happy paths.
- Tech stack: mainstream, production-ready, defensible choices.
- Return STRICT JSON only, no other characters.`;
}

interface RawBriefJSON {
  executiveSummary?: unknown;
  personas?: unknown;
  problemEvidence?: unknown;
  solutionOverview?: unknown;
  mvpFeatures?: unknown;
  userFlows?: unknown;
  techStack?: unknown;
}

function isString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

function isPersona(v: unknown): v is Persona {
  if (!v || typeof v !== "object") return false;
  const p = v as Persona;
  return (
    isString(p.name) &&
    isString(p.description) &&
    Array.isArray(p.painPoints) &&
    Array.isArray(p.goals)
  );
}

function isMvpFeature(v: unknown): v is MvpFeature {
  if (!v || typeof v !== "object") return false;
  const f = v as MvpFeature;
  return (
    isString(f.id) &&
    isString(f.title) &&
    (f.priority === "P0" || f.priority === "P1" || f.priority === "P2") &&
    isString(f.description)
  );
}

function isUserFlow(v: unknown): v is UserFlow {
  if (!v || typeof v !== "object") return false;
  const f = v as UserFlow;
  return isString(f.name) && Array.isArray(f.steps);
}

function isTechStack(v: unknown): v is TechStackRecommendation {
  if (!v || typeof v !== "object") return false;
  const s = v as TechStackRecommendation;
  return (
    typeof s.frontend === "string" &&
    typeof s.backend === "string" &&
    typeof s.database === "string" &&
    typeof s.hosting === "string" &&
    Array.isArray(s.thirdPartyApis) &&
    typeof s.reasoning === "string"
  );
}

export function parseBriefJSON(raw: string, projectId: string): Brief | null {
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }

  let parsed: RawBriefJSON;
  try {
    parsed = JSON.parse(clean) as RawBriefJSON;
  } catch {
    return null;
  }

  if (!isString(parsed.executiveSummary)) return null;
  if (!Array.isArray(parsed.personas) || !parsed.personas.every(isPersona)) return null;
  if (!parsed.problemEvidence || typeof parsed.problemEvidence !== "object") return null;
  const pe = parsed.problemEvidence as Brief["problemEvidence"];
  if (!isString(pe.problem) || typeof pe.intensity !== "number") return null;
  if (typeof pe.mentions !== "number" || typeof pe.sources !== "number") return null;
  if (!isString(parsed.solutionOverview)) return null;
  if (
    !Array.isArray(parsed.mvpFeatures) ||
    parsed.mvpFeatures.length < 4 ||
    parsed.mvpFeatures.length > 8 ||
    !parsed.mvpFeatures.every(isMvpFeature)
  ) {
    return null;
  }
  if (!Array.isArray(parsed.userFlows) || !parsed.userFlows.every(isUserFlow)) return null;
  if (!isTechStack(parsed.techStack)) return null;

  const personas = (parsed.personas as Persona[]).map((persona) => ({
    name: persona.name,
    description: persona.description,
    painPoints: persona.painPoints,
    goals: persona.goals,
    ...(typeof persona.quote === "string" ? { quote: persona.quote } : {}),
  }));
  const problemEvidence: Brief["problemEvidence"] = {
    problem: pe.problem,
    intensity: pe.intensity,
    mentions: pe.mentions,
    sources: pe.sources,
    ...(typeof pe.quote === "string" ? { quote: pe.quote } : {}),
  };

  const brief: Brief = {
    id: makeBriefId(),
    projectId,
    generatedAt: new Date().toISOString(),
    executiveSummary: parsed.executiveSummary,
    personas,
    problemEvidence,
    solutionOverview: parsed.solutionOverview,
    mvpFeatures: parsed.mvpFeatures as MvpFeature[],
    userFlows: parsed.userFlows as UserFlow[],
    techStack: parsed.techStack,
    markdown: "",
  };
  return brief;
}

export function serializeBriefToMarkdown(brief: Brief, projectName: string): string {
  const lines: string[] = [];
  lines.push(`# ${projectName} — Build Brief`);
  lines.push("");
  lines.push(`_Generated on ${new Date(brief.generatedAt).toLocaleString()}_`);
  lines.push("");
  lines.push("---");
  lines.push("");

  lines.push("## Executive Summary");
  lines.push("");
  lines.push(brief.executiveSummary);
  lines.push("");

  lines.push("## Personas");
  lines.push("");
  if (brief.personas.length === 0) {
    lines.push("_No personas identified._");
  } else {
    for (const p of brief.personas) {
      lines.push(`### ${p.name}`);
      lines.push("");
      lines.push(p.description);
      if (p.quote) {
        lines.push("");
        lines.push(`> "${p.quote}"`);
      }
      if (p.painPoints.length > 0) {
        lines.push("");
        lines.push("**Pain points:**");
        for (const pp of p.painPoints) lines.push(`- ${pp}`);
      }
      if (p.goals.length > 0) {
        lines.push("");
        lines.push("**Goals:**");
        for (const g of p.goals) lines.push(`- ${g}`);
      }
      lines.push("");
    }
  }

  lines.push("## Problem Evidence");
  lines.push("");
  lines.push(`**Problem:** ${brief.problemEvidence.problem}`);
  lines.push("");
  lines.push(`- **Intensity:** ${brief.problemEvidence.intensity}/10`);
  lines.push(`- **Mentions:** ${brief.problemEvidence.mentions}`);
  lines.push(`- **Sources:** ${brief.problemEvidence.sources}`);
  if (brief.problemEvidence.quote) {
    lines.push("");
    lines.push(`> "${brief.problemEvidence.quote}"`);
  }
  lines.push("");

  lines.push("## Solution Overview");
  lines.push("");
  lines.push(brief.solutionOverview);
  lines.push("");

  lines.push("## MVP Features");
  lines.push("");
  const byPriority: Record<"P0" | "P1" | "P2", MvpFeature[]> = {
    P0: [],
    P1: [],
    P2: [],
  };
  for (const f of brief.mvpFeatures) byPriority[f.priority].push(f);
  for (const level of ["P0", "P1", "P2"] as const) {
    if (byPriority[level].length === 0) continue;
    lines.push(`### ${level} — ${level === "P0" ? "Critical" : level === "P1" ? "Important" : "Nice to have"}`);
    lines.push("");
    for (const f of byPriority[level]) {
      lines.push(`- **${f.title}**: ${f.description}`);
    }
    lines.push("");
  }

  lines.push("## User Flows");
  lines.push("");
  for (const flow of brief.userFlows) {
    lines.push(`### ${flow.name}`);
    lines.push("");
    for (let i = 0; i < flow.steps.length; i++) {
      lines.push(`${i + 1}. ${flow.steps[i]}`);
    }
    lines.push("");
  }

  lines.push("## Tech Stack");
  lines.push("");
  lines.push(`- **Frontend:** ${brief.techStack.frontend}`);
  lines.push(`- **Backend:** ${brief.techStack.backend}`);
  lines.push(`- **Database:** ${brief.techStack.database}`);
  lines.push(`- **Hosting:** ${brief.techStack.hosting}`);
  if (brief.techStack.thirdPartyApis.length > 0) {
    lines.push(`- **Third-party APIs:** ${brief.techStack.thirdPartyApis.join(", ")}`);
  }
  lines.push("");
  lines.push(`**Rationale:** ${brief.techStack.reasoning}`);
  lines.push("");

  lines.push("---");
  lines.push("");
  lines.push("_Generated by Iceberg — Problem Discovery Platform_");
  return lines.join("\n");
}
