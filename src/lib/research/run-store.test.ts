import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configureRunStore,
  writeRun,
  readRun,
  listRuns,
  deleteRun,
  cleanupStaleRuns,
} from "./run-store";
import type { ResearchRun } from "@/types";

function makeRun(overrides: Partial<ResearchRun> = {}): ResearchRun {
  return {
    id: "run_" + Math.random().toString(36).slice(2, 8),
    projectId: "proj_1",
    topic: "Ledger",
    mode: "quick",
    status: "draft",
    agents: [],
    estimatedCostUsd: 0.1,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("run-store", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "runs-"));
    configureRunStore({ dir: tmpDir });
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes and reads a run", async () => {
    const run = makeRun();
    await writeRun(run);
    const loaded = await readRun(run.id);
    expect(loaded?.id).toBe(run.id);
    expect(loaded?.topic).toBe("Ledger");
  });

  it("returns null when reading a missing run", async () => {
    const res = await readRun("nonexistent");
    expect(res).toBeNull();
  });

  it("lists runs, optionally filtered by projectId", async () => {
    await writeRun(makeRun({ projectId: "p1" }));
    await writeRun(makeRun({ projectId: "p1" }));
    await writeRun(makeRun({ projectId: "p2" }));

    expect(await listRuns()).toHaveLength(3);
    expect(await listRuns("p1")).toHaveLength(2);
    expect(await listRuns("p2")).toHaveLength(1);
  });

  it("deletes a run", async () => {
    const run = makeRun();
    await writeRun(run);
    await deleteRun(run.id);
    expect(await readRun(run.id)).toBeNull();
  });

  it("cleanupStaleRuns removes runs older than maxAgeMs", async () => {
    const old = makeRun({
      createdAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    });
    const fresh = makeRun();
    await writeRun(old);
    await writeRun(fresh);

    const removed = await cleanupStaleRuns(24 * 3600 * 1000);
    expect(removed).toBe(1);
    expect(await readRun(fresh.id)).not.toBeNull();
    expect(await readRun(old.id)).toBeNull();
  });
});
