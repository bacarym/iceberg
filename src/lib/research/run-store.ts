import { mkdir, readFile, writeFile, unlink, readdir, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ResearchRun } from "@/types";

let dir = resolve(process.cwd(), ".runs");

export function configureRunStore(opts: { dir: string }): void {
  dir = resolve(opts.dir);
}

async function ensureDir(): Promise<void> {
  await mkdir(dir, { recursive: true });
}

function pathFor(runId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
    throw new Error(`Invalid runId: ${runId}`);
  }
  return join(dir, `${runId}.json`);
}

export async function writeRun(run: ResearchRun): Promise<void> {
  await ensureDir();
  const dest = pathFor(run.id);
  // Unique temp suffix prevents collisions when multiple concurrent writes
  // target the same run (orchestrator runs agents in parallel and each
  // updates the shared run object via writeRun).
  const tmp = `${dest}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
  await writeFile(tmp, JSON.stringify(run, null, 2), "utf-8");
  try {
    await rename(tmp, dest);
  } catch (err: unknown) {
    // If another concurrent rename beat us to it, the tmp may still exist.
    // The destination is already correct (last-write-wins). Best-effort clean up.
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }
}

export async function readRun(runId: string): Promise<ResearchRun | null> {
  try {
    const content = await readFile(pathFor(runId), "utf-8");
    return JSON.parse(content) as ResearchRun;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function listRuns(projectId?: string): Promise<ResearchRun[]> {
  await ensureDir();
  const files = (await readdir(dir)).filter(
    (f) => f.endsWith(".json") && !f.endsWith(".tmp.json"),
  );
  const runs: ResearchRun[] = [];
  for (const file of files) {
    try {
      const content = await readFile(join(dir, file), "utf-8");
      const run = JSON.parse(content) as ResearchRun;
      if (!projectId || run.projectId === projectId) {
        runs.push(run);
      }
    } catch {
      // skip malformed
    }
  }
  return runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteRun(runId: string): Promise<void> {
  try {
    await unlink(pathFor(runId));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

export async function cleanupStaleRuns(maxAgeMs: number): Promise<number> {
  const runs = await listRuns();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const run of runs) {
    if (new Date(run.createdAt).getTime() < cutoff) {
      await deleteRun(run.id);
      removed++;
    }
  }
  return removed;
}
