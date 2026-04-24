import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
} from "@/types";
import { writeRun } from "./run-store";
import { getSource } from "./sources";

export interface OrchestratorHooks {
  analyzeAgent: (
    agent: PlannedAgent,
    items: AgentRunResult["items"],
  ) => Promise<AgentRunResult["analysis"] | undefined>;
  synthesize: (run: ResearchRun) => Promise<ResearchReport>;
}

function now(): string {
  return new Date().toISOString();
}

async function runOneAgent(
  run: ResearchRun,
  agent: PlannedAgent,
  hooks: OrchestratorHooks,
): Promise<void> {
  agent.status = "running";
  await writeRun(run);

  const started = Date.now();
  try {
    const source = getSource(agent.sourceId);
    const fetchResult = await source.fetch({
      query: agent.query,
      maxItems:
        (agent.sourceParamsOverride?.maxItems as number) ??
        (run.mode === "quick" ? 10 : 20),
      extraParams: agent.sourceParamsOverride,
    });

    const analysis = await hooks.analyzeAgent(agent, fetchResult.items);

    agent.result = {
      itemsCount: fetchResult.items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: fetchResult.costUsd,
      items: fetchResult.items,
      analysis,
      warnings: fetchResult.warnings,
    };
    agent.status = "done";
  } catch (err) {
    agent.status = "error";
    agent.result = {
      itemsCount: 0,
      durationMs: Date.now() - started,
      costEstimateUsd: 0,
      items: [],
      error: (err as Error).message,
    };
  }
  await writeRun(run);
}

export async function runPlan(
  run: ResearchRun,
  hooks: OrchestratorHooks,
): Promise<void> {
  run.status = "running";
  run.startedAt = now();
  await writeRun(run);

  await Promise.all(run.agents.map((a) => runOneAgent(run, a, hooks)));

  const successCount = run.agents.filter((a) => a.status === "done").length;
  run.actualCostUsd = run.agents.reduce(
    (sum, a) => sum + (a.result?.costEstimateUsd ?? 0),
    0,
  );

  if (successCount === 0) {
    run.status = "failed";
  } else {
    try {
      run.report = await hooks.synthesize(run);
    } catch (err) {
      run.error = `synthesis failed: ${(err as Error).message}`;
    }
    run.status = successCount < run.agents.length ? "partial" : "done";
  }

  run.completedAt = now();
  await writeRun(run);
}
