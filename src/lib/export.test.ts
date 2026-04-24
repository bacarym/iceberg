import { describe, it, expect } from "vitest";
import { backlogToMarkdown } from "./export";
import type { Backlog } from "@/types";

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
});
