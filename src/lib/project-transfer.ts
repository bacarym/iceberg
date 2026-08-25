import type { Phase, Project } from "@/types";

export const PROJECT_TRANSFER_VERSION = 1;

const PHASES: Phase[] = ["ideation", "research", "solution"];

export type ProjectTransfer = {
  version: typeof PROJECT_TRANSFER_VERSION;
  exportedAt: string;
  project: Project;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isProjectTransferShape(value: unknown): value is Project {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.trim().length === 0) return false;
  if (typeof value.name !== "string" || value.name.trim().length === 0) {
    return false;
  }
  if (!PHASES.includes(value.currentPhase as Phase)) return false;
  if (!isRecord(value.phases)) return false;
  if (!isRecord(value.document)) return false;
  if (!Array.isArray(value.messages)) return false;
  return true;
}

export function buildProjectTransfer(project: Project): ProjectTransfer {
  return {
    version: PROJECT_TRANSFER_VERSION,
    exportedAt: new Date().toISOString(),
    project,
  };
}

export function extractProjectsFromTransfer(input: unknown): Project[] {
  if (isRecord(input) && isProjectTransferShape(input.project)) {
    return [input.project];
  }

  if (isRecord(input) && Array.isArray(input.projects)) {
    const projects = input.projects.filter(isProjectTransferShape);
    if (projects.length > 0) return projects;
  }

  if (isRecord(input) && isRecord(input.state) && Array.isArray(input.state.projects)) {
    const projects = input.state.projects.filter(isProjectTransferShape);
    if (projects.length > 0) return projects;
  }

  if (isProjectTransferShape(input)) {
    return [input];
  }

  throw new Error("This file is not a valid Iceberg project export.");
}

export function projectExportFilename(project: Project): string {
  const slug = project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `iceberg-${slug || "project"}-${project.id}.json`;
}

export function downloadProjectTransfer(project: Project): void {
  const payload = JSON.stringify(buildProjectTransfer(project), null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = projectExportFilename(project);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
