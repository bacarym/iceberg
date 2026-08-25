import { describe, it, expect } from "vitest";
import {
  backlogToMarkdown,
  generateBriefPDFHTML,
  generatePlainText,
  generateWordHTML,
} from "./export";
import type { Backlog, Brief, Document } from "@/types";

const researchDoc: Document = {
  id: "d1",
  projectName: "Alpha",
  createdAt: new Date("2026-04-24T10:00:00.000Z"),
  updatedAt: new Date("2026-04-24T10:00:00.000Z"),
  sections: [
    {
      id: "s1",
      phase: "ideation",
      title: "Core Problem",
      order: 1,
      content: [{ id: "c1", type: "text", value: "People waste time." }],
    },
  ],
};

const backlog: Backlog = {
  id: "bk1",
  projectId: "p1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  stories: [
    {
      id: "s1",
      title: "As a user, I want X, so that Y",
      priority: "P0",
      acceptanceCriteria: [{ id: "ac1", given: "G", when: "W", then: "T" }],
    },
    {
      id: "s2",
      title: "As a user, I want B, so that Z",
      priority: "P1",
      acceptanceCriteria: [],
    },
    {
      id: "s3",
      title: "As a user, I want C, so that A",
      priority: "P0",
      acceptanceCriteria: [],
    },
  ],
};

describe("document text and Word exports", () => {
  it("writes a plain-text document without markdown markers", () => {
    const text = generatePlainText(researchDoc);
    expect(text).toContain("Alpha");
    expect(text).toContain("Core Problem");
    expect(text).toContain("People waste time.");
    expect(text).not.toContain("# Alpha");
    expect(text).not.toContain("### Core Problem");
  });

  it("wraps the paper HTML as a Word-compatible document", () => {
    const html = generateWordHTML(researchDoc);
    expect(html).toContain("xmlns:w=");
    expect(html).toContain("Alpha");
    expect(html).toContain("Core Problem");
    expect(html).toContain("People waste time.");
  });
});

describe("backlogToMarkdown", () => {
  it("groups stories by priority (P0 first, then P1)", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    const p0Idx = md.indexOf("## P0");
    const p1Idx = md.indexOf("## P1");
    expect(p0Idx).toBeGreaterThan(-1);
    expect(p1Idx).toBeGreaterThan(p0Idx);
  });

  it("uses checkbox syntax for stories and AC", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).toContain("- [ ] **As a user, I want X, so that Y**");
    expect(md).toContain("- [ ] **Given** G, **when** W, **then** T");
  });

  it("includes project name in title", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).toContain("# Project X — Product Backlog");
  });

  it("omits a priority section with 0 stories", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).not.toContain("## P2");
  });

  it("escapes markdown control chars in story titles", () => {
    const bk: Backlog = {
      id: "bk",
      projectId: "p",
      generatedAt: "2026-04-24T10:00:00.000Z",
      stories: [
        {
          id: "s",
          title: "As a **bold** user, I want `code` > [link] so that X",
          priority: "P0",
          acceptanceCriteria: [],
        },
      ],
    };
    const md = backlogToMarkdown(bk, "Proj");
    expect(md).toContain(
      "\\*\\*bold\\*\\* user, I want \\`code\\` \\> \\[link\\]",
    );
    expect(md).not.toContain("**bold**");
    expect(md).not.toContain("`code`");
  });

  it("escapes markdown control chars in descriptions and AC fields", () => {
    const bk: Backlog = {
      id: "bk",
      projectId: "p",
      generatedAt: "2026-04-24T10:00:00.000Z",
      stories: [
        {
          id: "s",
          title: "Plain title",
          description: "A *very* important note | with pipe",
          priority: "P0",
          acceptanceCriteria: [
            { id: "ac", given: "user > admin", when: "_clicks_ #button", then: "~success~" },
          ],
        },
      ],
    };
    const md = backlogToMarkdown(bk, "Proj");
    expect(md).toContain("\\*very\\*");
    expect(md).toContain("\\|");
    expect(md).toContain("user \\> admin");
    expect(md).toContain("\\_clicks\\_ \\#button");
    expect(md).toContain("\\~success\\~");
  });

  it("leaves plain titles unchanged (no stray escapes)", () => {
    const bk: Backlog = {
      id: "bk",
      projectId: "p",
      generatedAt: "2026-04-24T10:00:00.000Z",
      stories: [
        {
          id: "s",
          title: "As a user, I want the plain title, so that nothing breaks",
          priority: "P0",
          acceptanceCriteria: [],
        },
      ],
    };
    const md = backlogToMarkdown(bk, "Project Y");
    expect(md).toContain(
      "- [ ] **As a user, I want the plain title, so that nothing breaks**",
    );
    expect(md).not.toContain("\\");
  });

  it("does NOT escape markdown control chars in the project name", () => {
    const bk: Backlog = {
      id: "bk",
      projectId: "p",
      generatedAt: "2026-04-24T10:00:00.000Z",
      stories: [
        {
          id: "s",
          title: "Plain",
          priority: "P0",
          acceptanceCriteria: [],
        },
      ],
    };
    const md = backlogToMarkdown(bk, "My *Fancy* Project");
    expect(md).toContain("# My *Fancy* Project — Product Backlog");
  });
});

const mockBrief: Brief = {
  id: "brief_1",
  projectId: "proj_1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  executiveSummary: "A lean summary.",
  personas: [
    { name: "Nina", description: "Newbie", quote: "help", painPoints: ["confused"], goals: ["safe"] },
  ],
  problemEvidence: {
    problem: "Setup confusion",
    intensity: 8,
    mentions: 42,
    quote: "I don't know where to start",
    sources: 7,
  },
  solutionOverview: "A guided widget.",
  mvpFeatures: [
    { id: "f1", title: "Brand picker", priority: "P0", description: "Pick a brand" },
    { id: "f2", title: "Tracking", priority: "P1", description: "Track setup" },
  ],
  userFlows: [{ name: "Setup", steps: ["one", "two"] }],
  techStack: {
    frontend: "Next.js",
    backend: "Next.js",
    database: "Postgres",
    hosting: "Vercel",
    thirdPartyApis: ["Stripe"],
    reasoning: "Lean",
  },
  markdown: "# Ledger — Build Brief\n...",
};

describe("generateBriefPDFHTML", () => {
  it("produces a standalone HTML document", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<html>");
    expect(html).toContain("</html>");
  });

  it("includes all 7 sections as <h2> headings", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("Executive Summary");
    expect(html).toContain("Personas");
    expect(html).toContain("Problem Evidence");
    expect(html).toContain("Solution Overview");
    expect(html).toContain("MVP Features");
    expect(html).toContain("User Flows");
    expect(html).toContain("Tech Stack");
  });

  it("includes project name in the <title> and <h1>", () => {
    const html = generateBriefPDFHTML(mockBrief, "Ledger Helper");
    expect(html).toContain("<title>Ledger Helper — Build Brief</title>");
    expect(html).toMatch(/<h1[^>]*>Ledger Helper/);
  });

  it("groups MVP features by priority", () => {
    const html = generateBriefPDFHTML(mockBrief, "P");
    const p0Idx = html.indexOf("P0");
    const p1Idx = html.indexOf("P1");
    expect(p0Idx).toBeGreaterThan(-1);
    expect(p1Idx).toBeGreaterThan(p0Idx);
  });

  it.each<[string, (b: Brief, v: string) => Brief]>([
    ["persona.name", (b, v) => ({ ...b, personas: [{ ...b.personas[0], name: v }] })],
    ["persona.description", (b, v) => ({ ...b, personas: [{ ...b.personas[0], description: v }] })],
    ["persona.quote", (b, v) => ({ ...b, personas: [{ ...b.personas[0], quote: v }] })],
    ["persona.painPoints[0]", (b, v) => ({ ...b, personas: [{ ...b.personas[0], painPoints: [v] }] })],
    ["persona.goals[0]", (b, v) => ({ ...b, personas: [{ ...b.personas[0], goals: [v] }] })],
    ["executiveSummary", (b, v) => ({ ...b, executiveSummary: v })],
    ["solutionOverview", (b, v) => ({ ...b, solutionOverview: v })],
    ["problemEvidence.problem", (b, v) => ({ ...b, problemEvidence: { ...b.problemEvidence, problem: v } })],
    ["problemEvidence.quote", (b, v) => ({ ...b, problemEvidence: { ...b.problemEvidence, quote: v } })],
    ["mvpFeatures[0].title", (b, v) => ({ ...b, mvpFeatures: [{ ...b.mvpFeatures[0], title: v }] })],
    ["mvpFeatures[0].description", (b, v) => ({ ...b, mvpFeatures: [{ ...b.mvpFeatures[0], description: v }] })],
    ["userFlows[0].name", (b, v) => ({ ...b, userFlows: [{ ...b.userFlows[0], name: v }] })],
    ["userFlows[0].steps[0]", (b, v) => ({ ...b, userFlows: [{ ...b.userFlows[0], steps: [v] }] })],
    ["techStack.frontend", (b, v) => ({ ...b, techStack: { ...b.techStack, frontend: v } })],
    ["techStack.backend", (b, v) => ({ ...b, techStack: { ...b.techStack, backend: v } })],
    ["techStack.database", (b, v) => ({ ...b, techStack: { ...b.techStack, database: v } })],
    ["techStack.hosting", (b, v) => ({ ...b, techStack: { ...b.techStack, hosting: v } })],
    ["techStack.thirdPartyApis[0]", (b, v) => ({ ...b, techStack: { ...b.techStack, thirdPartyApis: [v] } })],
    ["techStack.reasoning", (b, v) => ({ ...b, techStack: { ...b.techStack, reasoning: v } })],
    ["projectName", (b) => b],
  ])("escapes HTML in field %s (XSS defense)", (field, mutate) => {
    const payload = "<script>alert('xss')</script>";
    const modified = mutate(mockBrief, payload);
    const name = field === "projectName" ? payload : "Ledger Helper";
    const html = generateBriefPDFHTML(modified, name);
    expect(html).not.toMatch(/<script[^>]*>alert/i);
    expect(html).toContain("&lt;script&gt;");
  });
});
