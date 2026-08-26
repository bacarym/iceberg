import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as runStore from "./run-store";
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

  it("serializes cancellation against racing worker persistence", async () => {
    type MutateRun = (
      runId: string,
      mutate: (
        current: ResearchRun | null,
      ) => ResearchRun | undefined | Promise<ResearchRun | undefined>,
    ) => Promise<{ run: ResearchRun | null; written: boolean }>;
    const mutateRun = (
      runStore as typeof runStore & { mutateRun?: MutateRun }
    ).mutateRun;
    expect(mutateRun).toBeTypeOf("function");
    if (!mutateRun) return;

    const initial = makeRun({ id: "run_race", status: "running" });
    await writeRun(initial);

    let releaseWorker!: () => void;
    let workerEntered!: () => void;
    const workerGate = new Promise<void>((resolve) => {
      releaseWorker = resolve;
    });
    const workerStarted = new Promise<void>((resolve) => {
      workerEntered = resolve;
    });
    const worker = mutateRun(initial.id, async (current) => {
      workerEntered();
      await workerGate;
      if (current?.status === "cancelled") return undefined;
      return { ...current!, status: "running" };
    });
    await workerStarted;
    const cancel = mutateRun(initial.id, (current) => ({
      ...current!,
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
    }));
    releaseWorker();
    await Promise.all([worker, cancel]);

    expect((await readRun(initial.id))?.status).toBe("cancelled");

    await writeRun({ ...initial, status: "running" });
    let releaseCancel!: () => void;
    let cancelEntered!: () => void;
    const cancelGate = new Promise<void>((resolve) => {
      releaseCancel = resolve;
    });
    const cancelStarted = new Promise<void>((resolve) => {
      cancelEntered = resolve;
    });
    const heldCancel = mutateRun(initial.id, async (current) => {
      cancelEntered();
      await cancelGate;
      return {
        ...current!,
        status: "cancelled",
        cancelledAt: new Date().toISOString(),
      };
    });
    await cancelStarted;
    let queuedWorkerSkipped = false;
    const queuedWorker = mutateRun(initial.id, (current) => {
      if (current?.status === "cancelled") {
        queuedWorkerSkipped = true;
        return undefined;
      }
      return { ...current!, status: "running" };
    });
    releaseCancel();
    await Promise.all([heldCancel, queuedWorker]);

    expect(queuedWorkerSkipped).toBe(true);
    expect((await readRun(initial.id))?.status).toBe("cancelled");
  });
});
