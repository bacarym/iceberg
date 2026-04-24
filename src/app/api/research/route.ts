import { NextRequest, NextResponse } from "next/server";

/**
 * Web Research API using Tavily
 * 
 * Tavily is specialized for AI applications - it returns clean, 
 * relevant results optimized for LLM consumption.
 */

interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
}

interface TavilyResponse {
  answer?: string;
  results: TavilySearchResult[];
  query: string;
}

interface ResearchRequest {
  query: string;
  targetAudience?: string;
  problem?: string;
  searchDepth?: "basic" | "advanced";
  maxResults?: number;
}

interface ProcessedResult {
  title: string;
  url: string;
  snippet: string;
  relevanceScore: number;
  source: string;
}

// Extract domain from URL
function extractDomain(url: string): string {
  try {
    const domain = new URL(url).hostname.replace("www.", "");
    return domain;
  } catch {
    return url;
  }
}

// Process and clean search results
function processResults(results: TavilySearchResult[]): ProcessedResult[] {
  return results.map((result) => ({
    title: result.title,
    url: result.url,
    snippet: result.content.slice(0, 300) + (result.content.length > 300 ? "..." : ""),
    relevanceScore: Math.round(result.score * 100),
    source: extractDomain(result.url),
  }));
}

// Build optimized search query
function buildSearchQuery(request: ResearchRequest): string {
  const parts: string[] = [];
  
  // Add main query
  parts.push(request.query);
  
  // Add context for better results
  if (request.targetAudience) {
    parts.push(`"${request.targetAudience}"`);
  }
  
  if (request.problem) {
    parts.push(`problems OR frustrations OR complaints`);
  }
  
  // Add useful search modifiers
  parts.push("site:reddit.com OR site:quora.com OR forum");
  
  return parts.join(" ");
}

// Analyze results for pain points
function analyzePainPoints(results: ProcessedResult[], answer?: string): {
  painPoints: string[];
  sentiment: "negative" | "mixed" | "neutral";
  validationStrength: "strong" | "medium" | "weak";
} {
  const allText = results.map(r => r.snippet.toLowerCase()).join(" ");
  
  // Count negative sentiment indicators
  const negativeWords = ["frustrated", "annoying", "problem", "issue", "hate", "difficult", "struggle", "pain", "fail", "broken", "expensive", "waste", "terrible", "worst"];
  let negativeCount = 0;
  negativeWords.forEach(word => {
    const matches = allText.match(new RegExp(word, "gi"));
    if (matches) negativeCount += matches.length;
  });
  
  // Extract pain points from snippets
  const painPoints: string[] = [];
  const painPatterns = [
    /(?:problem|issue|struggle|frustrat)[^.]*\./gi,
    /(?:wish|want|need)[^.]*(?:easier|better|faster)[^.]*/gi,
    /(?:hate|annoying|difficult)[^.]*/gi,
  ];
  
  results.forEach(result => {
    painPatterns.forEach(pattern => {
      const matches = result.snippet.match(pattern);
      if (matches) {
        matches.forEach(match => {
          if (match.length > 20 && match.length < 200) {
            painPoints.push(match.trim());
          }
        });
      }
    });
  });
  
  // Determine sentiment
  let sentiment: "negative" | "mixed" | "neutral" = "neutral";
  if (negativeCount > 10) sentiment = "negative";
  else if (negativeCount > 3) sentiment = "mixed";
  
  // Determine validation strength
  let validationStrength: "strong" | "medium" | "weak" = "weak";
  if (results.length >= 8 && painPoints.length >= 3 && sentiment !== "neutral") {
    validationStrength = "strong";
  } else if (results.length >= 4 && painPoints.length >= 1) {
    validationStrength = "medium";
  }
  
  return {
    painPoints: [...new Set(painPoints)].slice(0, 5), // Unique, max 5
    sentiment,
    validationStrength,
  };
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.TAVILY_API_KEY;
    
    if (!apiKey) {
      // Return mock data for development
      console.log("No TAVILY_API_KEY found, returning mock data");
      return NextResponse.json({
        success: true,
        mock: true,
        query: "mock query",
        answer: "This is mock research data. Add TAVILY_API_KEY to your environment to get real results.",
        results: [
          {
            title: "Example Forum Discussion",
            url: "https://reddit.com/r/example",
            snippet: "Users are frustrated with the current solutions. Many have expressed problems with...",
            relevanceScore: 85,
            source: "reddit.com",
          },
          {
            title: "Community Feedback Thread",
            url: "https://quora.com/example",
            snippet: "I struggle with this issue daily. The biggest problem is that existing tools don't...",
            relevanceScore: 78,
            source: "quora.com",
          },
        ],
        analysis: {
          painPoints: ["Users frustrated with current solutions", "Existing tools don't meet needs"],
          sentiment: "mixed",
          validationStrength: "medium",
        },
      });
    }

    const body: ResearchRequest = await req.json();
    
    if (!body.query) {
      return NextResponse.json(
        { error: "Query is required" },
        { status: 400 }
      );
    }

    // Helper function to call Tavily
    const searchTavily = async (query: string, domains: string[] = []) => {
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
      if (!response.ok) throw new Error("Tavily search failed");
      return response.json();
    };

    // Run 3 deep searches in parallel
    const topic = body.query;
    const audience = body.targetAudience || "";
    
    console.log("Starting deep research for:", topic);

    const [
      problemsSearch,
      questionsSearch,
      complaintsSearch,
    ] = await Promise.all([
      // Search 1: Problems and frustrations on Reddit
      searchTavily(
        `${topic} ${audience} problems frustrations issues complaints site:reddit.com`,
        ["reddit.com"]
      ),
      // Search 2: Questions and confusion
      searchTavily(
        `${topic} ${audience} questions confused help needed how to`,
        ["reddit.com", "quora.com"]
      ),
      // Search 3: Negative experiences and reviews
      searchTavily(
        `${topic} ${audience} bad experience worst hate disappointed`,
        ["reddit.com", "trustpilot.com", "quora.com"]
      ),
    ]);

    console.log("Research complete. Processing results...");

    // Combine and deduplicate results
    const allResults = [
      ...processResults(problemsSearch.results || []),
      ...processResults(questionsSearch.results || []),
      ...processResults(complaintsSearch.results || []),
    ];

    // Remove duplicates by URL
    const uniqueResults = allResults.filter((result, index, self) =>
      index === self.findIndex(r => r.url === result.url)
    );

    // Sort by relevance
    uniqueResults.sort((a, b) => b.relevanceScore - a.relevanceScore);

    // Take top 15 results
    const topResults = uniqueResults.slice(0, 15);
    
    // Analyze for pain points
    const analysis = analyzePainPoints(topResults, problemsSearch.answer);

    // Create detailed findings
    const findings = {
      problems: {
        query: `${topic} problems frustrations`,
        answer: problemsSearch.answer,
        resultCount: problemsSearch.results?.length || 0,
      },
      questions: {
        query: `${topic} questions confused`,
        answer: questionsSearch.answer,
        resultCount: questionsSearch.results?.length || 0,
      },
      complaints: {
        query: `${topic} bad experience`,
        answer: complaintsSearch.answer,
        resultCount: complaintsSearch.results?.length || 0,
      },
    };

    return NextResponse.json({
      success: true,
      query: body.query,
      answer: problemsSearch.answer,
      results: topResults,
      analysis,
      findings,
      totalResults: topResults.length,
      searchesCompleted: 3,
    });

  } catch (error) {
    console.error("Research API error:", error);
    return NextResponse.json(
      { error: "Unexpected error during research" },
      { status: 500 }
    );
  }
}

// GET endpoint to check API status
export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "Tavily Web Research",
    hasApiKey: !!process.env.TAVILY_API_KEY,
  });
}
