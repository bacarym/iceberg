import { NextRequest, NextResponse } from "next/server";

/**
 * Deep Research API - Multi-agent research with report generation
 * 
 * This API orchestrates 4 specialized research agents and generates
 * a comprehensive Markdown report with citations.
 */

interface TavilyResult {
  title: string;
  url: string;
  content: string;
  score: number;
}

interface AgentResult {
  agent: string;
  query: string;
  results: TavilyResult[];
  answer?: string;
  status: "pending" | "searching" | "complete" | "error";
}

interface DeepResearchRequest {
  topic: string;
  context?: string;
  targetAudience?: string;
}

// Helper to call Tavily API
async function searchTavily(
  apiKey: string,
  query: string,
  domains: string[] = []
): Promise<{ results: TavilyResult[]; answer?: string }> {
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "advanced",
        include_answer: true,
        include_raw_content: true,
        max_results: 8,
        ...(domains.length > 0 && { include_domains: domains }),
      }),
    });

    if (!response.ok) {
      console.error("Tavily error:", await response.text());
      return { results: [] };
    }

    const data = await response.json();
    return {
      results: data.results || [],
      answer: data.answer,
    };
  } catch (error) {
    console.error("Tavily search error:", error);
    return { results: [] };
  }
}

// Generate report using Gemini
async function generateReport(
  geminiKey: string,
  topic: string,
  agentResults: AgentResult[]
): Promise<string> {
  // Compile all sources with numbers
  const allSources: { url: string; title: string; content: string }[] = [];
  agentResults.forEach((agent) => {
    agent.results.forEach((result) => {
      if (!allSources.find((s) => s.url === result.url)) {
        allSources.push({
          url: result.url,
          title: result.title,
          content: result.content.slice(0, 500),
        });
      }
    });
  });

  // Build context for Gemini
  const sourcesContext = allSources
    .map(
      (s, i) =>
        `[${i + 1}] ${s.title}\nURL: ${s.url}\nContent: ${s.content}\n`
    )
    .join("\n---\n");

  const agentSummaries = agentResults
    .map(
      (a) =>
        `### ${a.agent}\nQuery: ${a.query}\nAnswer: ${a.answer || "No summary"}\nSources found: ${a.results.length}`
    )
    .join("\n\n");

  const prompt = `You are an expert research analyst. Based on the following research data about "${topic}", write a comprehensive research report in Markdown format.

## Research Agent Findings:
${agentSummaries}

## Source Materials:
${sourcesContext}

## Your Task:
Write a detailed research report (800-1200 words) that:

1. **Title**: Create an engaging, specific title about the key finding
2. **Introduction**: 2-3 paragraphs summarizing the main problems discovered
3. **Main Sections** (4-6 sections): Each covering a major theme found in the research
   - Use specific examples from the sources
   - Include citations like [1], [2] referencing the source numbers above
   - Quote actual user complaints when relevant
4. **Conclusion**: Summarize key insights and implications

## Format Requirements:
- Use ## for main section headings
- Include [X] citations throughout (X = source number)
- Be specific - mention real examples, numbers, quotes from sources
- Focus on USER PROBLEMS and PAIN POINTS
- Write in a professional but engaging tone

## Sources Section:
At the end, list all cited sources in this format:
### Sources
1. [Title](URL)
2. [Title](URL)
...

Write the report now:`;

  try {
    const geminiModel = process.env.GEMINI_MODEL || "gemini-2.0-flash";
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 4096,
          },
        }),
      }
    );

    if (!response.ok) {
      console.error("Gemini error:", await response.text());
      return "# Research Report\n\nFailed to generate report. Please try again.";
    }

    const data = await response.json();
    return (
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "# Research Report\n\nNo content generated."
    );
  } catch (error) {
    console.error("Report generation error:", error);
    return "# Research Report\n\nError generating report.";
  }
}

export async function POST(req: NextRequest) {
  const tavilyKey = process.env.TAVILY_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!tavilyKey || !geminiKey) {
    return NextResponse.json(
      { error: "Missing API keys (TAVILY_API_KEY or GEMINI_API_KEY)" },
      { status: 500 }
    );
  }

  try {
    const body: DeepResearchRequest = await req.json();
    const { topic, context = "", targetAudience = "" } = body;

    if (!topic) {
      return NextResponse.json(
        { error: "Topic is required" },
        { status: 400 }
      );
    }

    console.log(`[Deep Research] Starting for topic: ${topic}`);
    const startTime = Date.now();

    // Define 4 specialized research agents
    const agents = [
      {
        name: "Reddit product complaints",
        query: `${topic} ${context} problems complaints frustrations issues site:reddit.com`,
        domains: ["reddit.com"],
        emoji: "😤",
      },
      {
        name: "Reddit general sector research",
        query: `${topic} ${targetAudience} experience review honest opinion site:reddit.com`,
        domains: ["reddit.com"],
        emoji: "🔍",
      },
      {
        name: "Web reviews and UX issues",
        query: `${topic} ${context} user experience UX problems reviews`,
        domains: ["trustpilot.com", "g2.com", "capterra.com", "reddit.com"],
        emoji: "⭐",
      },
      {
        name: "Trust and purchase concerns",
        query: `${topic} ${context} trust security concerns buying purchase decision`,
        domains: ["reddit.com", "quora.com"],
        emoji: "🛡️",
      },
    ];

    // Run all 4 searches in parallel
    console.log(`[Deep Research] Launching ${agents.length} agents...`);
    
    const searchPromises = agents.map(async (agent) => {
      const result = await searchTavily(tavilyKey, agent.query, agent.domains);
      return {
        agent: agent.name,
        emoji: agent.emoji,
        query: agent.query,
        results: result.results,
        answer: result.answer,
        status: "complete" as const,
        sourcesCount: result.results.length,
      };
    });

    const agentResults = await Promise.all(searchPromises);
    
    const searchTime = Date.now() - startTime;
    console.log(`[Deep Research] Searches complete in ${searchTime}ms`);

    // Count total unique sources
    const allUrls = new Set<string>();
    agentResults.forEach((r) => r.results.forEach((s) => allUrls.add(s.url)));
    const totalSources = allUrls.size;

    console.log(`[Deep Research] Found ${totalSources} unique sources`);
    console.log(`[Deep Research] Generating report...`);

    // Generate comprehensive report
    const reportStartTime = Date.now();
    const report = await generateReport(geminiKey, topic, agentResults);
    const reportTime = Date.now() - reportStartTime;

    console.log(`[Deep Research] Report generated in ${reportTime}ms`);

    const totalTime = Date.now() - startTime;
    console.log(`[Deep Research] Total time: ${totalTime}ms`);

    return NextResponse.json({
      success: true,
      topic,
      agents: agentResults.map((a) => ({
        name: a.agent,
        emoji: a.emoji,
        status: a.status,
        sourcesCount: a.sourcesCount,
        sources: a.results.map((r) => ({
          title: r.title,
          url: r.url,
          domain: new URL(r.url).hostname.replace("www.", ""),
        })),
      })),
      report,
      stats: {
        totalSources,
        searchTimeMs: searchTime,
        reportTimeMs: reportTime,
        totalTimeMs: totalTime,
      },
    });
  } catch (error) {
    console.error("[Deep Research] Error:", error);
    return NextResponse.json(
      { error: "Research failed" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "Deep Research API",
    agents: 4,
    hasKeys: {
      tavily: !!process.env.TAVILY_API_KEY,
      gemini: !!process.env.GEMINI_API_KEY,
    },
  });
}
