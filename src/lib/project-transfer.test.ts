import { describe, expect, it } from "vitest";
import {
  buildProjectTransfer,
  extractProjectsFromTransfer,
  projectExportFilename,
} from "./project-transfer";
import type { Project } from "@/types";

const sampleProject = {
  id: "msokd6nnagm",
  name: "Friendship breakup app",
  currentPhase: "ideation",
  phases: {
    ideation: "completed",
    research: "completed",
    solution: "current",
  },
  document: { id: "doc_1", sections: [] },
  messages: [{ id: "m1", role: "user", content: "hello" }],
} as unknown as Project;

describe("project-transfer", () => {
  it("builds a versioned single-project export", () => {
    const transfer = buildProjectTransfer(sampleProject);

    expect(transfer.version).toBe(1);
    expect(transfer.project.id).toBe("msokd6nnagm");
    expect(Number.isNaN(Date.parse(transfer.exportedAt))).toBe(false);
  });

  it("reads a versioned export, a raw project, or a persist dump", () => {
    expect(extractProjectsFromTransfer(buildProjectTransfer(sampleProject))).toEqual([
      sampleProject,
    ]);
    expect(extractProjectsFromTransfer(sampleProject)).toEqual([sampleProject]);
    expect(
      extractProjectsFromTransfer({
        state: { projects: [sampleProject], currentProjectId: sampleProject.id },
      }),
    ).toEqual([sampleProject]);
  });

  it("rejects files that are not Iceberg projects", () => {
    expect(() => extractProjectsFromTransfer({ foo: "bar" })).toThrow(
      /not a valid Iceberg project export/,
    );
  });

  it("names the download from the project title and id", () => {
    expect(projectExportFilename(sampleProject)).toBe(
      "iceberg-friendship-breakup-app-msokd6nnagm.json",
    );
  });
});
