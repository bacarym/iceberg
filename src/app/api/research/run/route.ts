import { NextRequest, NextResponse } from "next/server";
import { mutateRun } from "@/lib/research/run-store";
import {
  runPlan,
  runSingleAgent,
  finalizeRunState,
  type OrchestratorHooks,
} from "@/lib/research/orchestrator";
import { analyzeAgent, synthesize } from "@/lib/research/synthesizer";
import { bootstrapSources } from "@/lib/research/sources/bootstrap";
import { maybeCleanup } from "@/lib/research/cleanup-scheduler";
import {
  resolveAppModelIdStrict,
  type AppModelId,
} from "@/lib/llm/models";
import type { PlannedAgent, ResearchRun } from "@/types";
import {
  cancelRunScope,
  clearRunCancellationScope,
  hasActiveRunCancellationScope,
  startRunCancellationScope,
} from "@/lib/research/run-cancellation";
import { isValidTikTokQueryPlan } from "@/lib/research/tiktok-query-plan";
import { getAgentAvailabilityError } from "@/lib/research/source-availability";
import {
  getPlannedAgentValidationError,
  getAgentSourceSelectionError,
  getResearchRunValidationError,
  isNonEmptyString,
  isRecord,
  isSafeRunId,
} from "@/lib/research/validation";

bootstrapSources();

function makeHooks(modelId: AppModelId): OrchestratorHooks {
  return {
    analyzeAgent: (agent, items, tiktokSignalFacts) =>
      analyzeAgent(agent, items, modelId, tiktokSignalFacts),
    synthesize: (currentRun) => synthesize(currentRun, modelId),
  };
}

function resolveRunModel(run: ResearchRun): AppModelId {
  return resolveAppModelIdStrict(
    (run as { modelId?: unknown }).modelId,
  );
}

function validateRunAgents(run: ResearchRun): string | null {
  const agentIds = new Set<string>();
  let tiktokAgentCount = 0;
  for (const agent of run.agents) {
    const availabilityError = getAgentAvailabilityError(agent);
    if (availabilityError) return availabilityError;
    const selectionError = getAgentSourceSelectionError(agent, run);
    if (selectionError) return selectionError;
    if (agentIds.has(agent.id)) return "Research agent IDs must be unique.";
    agentIds.add(agent.id);

    if (agent.sourceId === "apify-tiktok") {
      tiktokAgentCount += 1;
      if (run.mode !== "deep") {
        return "TikTok Signal Intelligence is available only in deep mode.";
      }
      if (!isValidTikTokQueryPlan(agent.tiktokQueryPlan)) {
        return "TikTok Signal Intelligence requires a valid five-query plan.";
      }
    } else if (agent.tiktokQueryPlan) {
      return "Only TikTok agents can include a TikTok query plan.";
    }
  }
  return tiktokAgentCount > 1
    ? "A research run can include only one TikTok agent."
    : null;
}

function validateRunForStart(run: ResearchRun): string | null {
  if (run.status !== "draft") return "Only draft research runs can be started.";
  if (run.agents.length === 0) return "The research run needs at least one agent.";
  return validateRunAgents(run);
}

function startPayloadMatchesPersisted(
  provided: ResearchRun,
  persisted: ResearchRun,
): boolean {
  const providedSources = provided.allowedSources;
  const persistedSources = persisted.allowedSources;
  const sourceSelectionMatches = providedSources === undefined
    ? persistedSources === undefined
    : persistedSources !== undefined &&
      providedSources.length === persistedSources.length &&
      providedSources.every((source) => persistedSources.includes(source));

  return (
    provided.id === persisted.id &&
    provided.projectId === persisted.projectId &&
    provided.topic === persisted.topic &&
    provided.context === persisted.context &&
    provided.mode === persisted.mode &&
    provided.allowWebFallback === persisted.allowWebFallback &&
    sourceSelectionMatches &&
    resolveRunModel(provided) === resolveRunModel(persisted) &&
    provided.createdAt === persisted.createdAt
  );
}

function canExtendCompletedRun(status: ResearchRun["status"]): boolean {
  return status === "done" || status === "partial" || status === "failed" || status === "cancelled";
}

const RUN_ACTIONS = new Set([
  "start",
  "cancel",
  "rerun-agent",
  "add-agent",
]);

interface PendingRunTransition {
  cancelled: boolean;
}

const pendingRunTransitions = new Map<string, PendingRunTransition>();
const activeCancellationRequests = new Map<string, number>();

function beginCancellationRequest(runId: string): void {
  activeCancellationRequests.set(
    runId,
    (activeCancellationRequests.get(runId) ?? 0) + 1,
  );
}

function endCancellationRequest(runId: string): void {
  const remaining = (activeCancellationRequests.get(runId) ?? 1) - 1;
  if (remaining <= 0) {
    activeCancellationRequests.delete(runId);
  } else {
    activeCancellationRequests.set(runId, remaining);
  }
}

function reserveRunTransition(runId: string): PendingRunTransition | null {
  if (
    pendingRunTransitions.has(runId) ||
    hasActiveRunCancellationScope(runId)
  ) {
    return null;
  }
  const reservation = {
    cancelled: (activeCancellationRequests.get(runId) ?? 0) > 0,
  };
  pendingRunTransitions.set(runId, reservation);
  return reservation;
}

function cancelPendingRunTransition(runId: string): boolean {
  const reservation = pendingRunTransitions.get(runId);
  if (!reservation) return false;
  reservation.cancelled = true;
  return true;
}

function releaseRunTransition(
  runId: string,
  reservation: PendingRunTransition,
): void {
  if (pendingRunTransitions.get(runId) === reservation) {
    pendingRunTransitions.delete(runId);
  }
}

function invalidRunResponse(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(req: NextRequest) {
  // Best-effort opportunistic cleanup of stale runs on disk.
  void maybeCleanup();
  try {
    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!isRecord(parsed)) {
        return invalidRunResponse("Request body must be an object.");
      }
      body = parsed;
    } catch {
      return invalidRunResponse("Request body must be valid JSON.");
    }
    if (
      !isSafeRunId(body.runId) ||
      typeof body.action !== "string" ||
      !RUN_ACTIONS.has(body.action)
    ) {
      return invalidRunResponse("Invalid runId or action.");
    }
    const runId = body.runId;
    const action = body.action;

    if (action === "start") {
      if (body.payload !== undefined && !isRecord(body.payload)) {
        return invalidRunResponse("Start payload must be an object.");
      }
      const payload = body.payload as Record<string, unknown> | undefined;
      const providedValue = payload?.run;
      if (providedValue !== undefined) {
        const providedError = getResearchRunValidationError(providedValue);
        if (providedError) return invalidRunResponse(providedError);
      }
      const providedRun = providedValue as ResearchRun | undefined;
      if (providedRun) {
        if (providedRun.id !== runId) {
          return invalidRunResponse("Run ID does not match the request.");
        }
        const providedValidationError = validateRunForStart(providedRun);
        if (providedValidationError) {
          return invalidRunResponse(providedValidationError);
        }
      }

      let startOutcome:
        | "started"
        | "missing"
        | "invalid"
        | "duplicate"
        | "active"
        | "mismatch" = "missing";
      let outcomeDetail = "";
      const transition = await mutateRun(runId, (persisted) => {
        if (persisted) {
          const persistedError = getResearchRunValidationError(persisted);
          if (persistedError) {
            startOutcome = "invalid";
            outcomeDetail = persistedError;
            return undefined;
          }
          if (persisted.id !== runId) {
            startOutcome = "invalid";
            outcomeDetail = "Run ID does not match the request.";
            return undefined;
          }
          if (persisted.status !== "draft") {
            startOutcome = "duplicate";
            return undefined;
          }
          if (
            providedRun &&
            !startPayloadMatchesPersisted(providedRun, persisted)
          ) {
            startOutcome = "mismatch";
            return undefined;
          }
        }

        if (hasActiveRunCancellationScope(runId)) {
          startOutcome = "active";
          return undefined;
        }

        const sourceRun = persisted ?? providedRun;
        if (!sourceRun) {
          startOutcome = "missing";
          return undefined;
        }
        const selectedRun: ResearchRun =
          persisted && providedRun
            ? {
                ...persisted,
                agents: providedRun.agents,
                estimatedCostUsd: providedRun.estimatedCostUsd,
                estimatedDurationSec: providedRun.estimatedDurationSec,
              }
            : sourceRun;
        const validationError = validateRunForStart(selectedRun);
        if (validationError) {
          startOutcome = "invalid";
          outcomeDetail = validationError;
          return undefined;
        }

        let modelId: AppModelId;
        try {
          modelId = resolveRunModel(selectedRun);
        } catch {
          startOutcome = "invalid";
          outcomeDetail = "Unsupported research model.";
          return undefined;
        }
        const runningRun: ResearchRun = {
          ...selectedRun,
          modelId,
          status: "running",
          startedAt: new Date().toISOString(),
        };
        delete runningRun.report;
        delete runningRun.error;
        delete runningRun.completedAt;
        delete runningRun.cancelledAt;
        startOutcome = "started";
        return runningRun;
      });

      if (startOutcome === "missing") {
        return NextResponse.json(
          { error: `Run not found: ${runId}` },
          { status: 404 },
        );
      }
      if (startOutcome === "invalid") {
        return invalidRunResponse(outcomeDetail);
      }
      if (startOutcome === "mismatch") {
        return NextResponse.json(
          { error: "Start payload does not match the persisted draft." },
          { status: 409 },
        );
      }
      if (startOutcome === "duplicate") {
        return NextResponse.json(
          { error: "This research run has already been started." },
          { status: 409 },
        );
      }
      if (startOutcome === "active") {
        return NextResponse.json(
          { error: "This research run is already starting or running." },
          { status: 409 },
        );
      }
      const run = transition.written ? transition.run : null;
      if (!run || run.status !== "running") {
        return NextResponse.json(
          { error: "Research run could not be started." },
          { status: 409 },
        );
      }
      const modelId = resolveRunModel(run);
      const signal = startRunCancellationScope(run.id);
      const hooks = makeHooks(modelId);

      queueMicrotask(async () => {
        try {
          await runPlan(run, hooks, signal);
        } catch (err) {
          console.error("runPlan failed", err);
        } finally {
          clearRunCancellationScope(run.id, signal);
        }
      });

      return NextResponse.json({ accepted: true, runId: run.id });
    }

    if (action === "cancel") {
      beginCancellationRequest(runId);
      try {
        let cancellationObserved = cancelPendingRunTransition(runId);
        if (cancelRunScope(runId)) cancellationObserved = true;
        let outcome: "cancelled" | "missing" | "invalid" | "terminal" =
          "missing";
        let outcomeDetail = "";
        await mutateRun(runId, (existing) => {
          if (cancelPendingRunTransition(runId)) cancellationObserved = true;
          if (cancelRunScope(runId)) cancellationObserved = true;
          if (!existing) return undefined;
          const validationError = getResearchRunValidationError(existing);
          if (validationError) {
            outcome = "invalid";
            outcomeDetail = validationError;
            return undefined;
          }
          if (
            existing.status === "done" ||
            existing.status === "failed" ||
            existing.status === "partial" ||
            existing.status === "cancelled"
          ) {
            if (!cancellationObserved) {
              outcome = "terminal";
              outcomeDetail = existing.status;
              return undefined;
            }
          }
          outcome = "cancelled";
          return {
            ...existing,
            agents: existing.agents.map((agent) =>
              agent.status === "pending" || agent.status === "running"
                ? { ...agent, status: "skipped" as const }
                : agent,
            ),
            status: "cancelled" as const,
            cancelledAt: new Date().toISOString(),
          };
        });

        if (outcome === "missing") {
          return NextResponse.json(
            { error: `Run not found: ${runId}` },
            { status: 404 },
          );
        }
        if (outcome === "invalid") {
          return invalidRunResponse(outcomeDetail);
        }
        if (outcome === "terminal") {
          return NextResponse.json(
            { error: `Run already terminal: ${outcomeDetail}` },
            { status: 409 },
          );
        }
        return NextResponse.json({ accepted: true, runId });
      } finally {
        endCancellationRequest(runId);
      }
    }

    if (action === "rerun-agent") {
      if (
        !isNonEmptyString(body.agentId) ||
        (body.mode !== undefined &&
          body.mode !== "replace" &&
          body.mode !== "keep-previous")
      ) {
        return invalidRunResponse("Invalid rerun-agent payload.");
      }
      const agentId = body.agentId;
      const mode = body.mode ?? "replace";
      const reservation = reserveRunTransition(runId);
      if (!reservation) {
        return NextResponse.json(
          { error: "This research run already has active work." },
          { status: 409 },
        );
      }

      let outcome:
        | "started"
        | "missing"
        | "invalid"
        | "conflict"
        | "agent-missing"
        | "cancelled" = "missing";
      let outcomeDetail = "";
      let transition;
      try {
        transition = await mutateRun(runId, (persisted) => {
          if (!persisted) {
            outcome = "missing";
            return undefined;
          }
          const runValidationError =
            getResearchRunValidationError(persisted);
          if (runValidationError) {
            outcome = "invalid";
            outcomeDetail = runValidationError;
            return undefined;
          }
          if (persisted.id !== runId) {
            outcome = "invalid";
            outcomeDetail = "Run ID does not match the request.";
            return undefined;
          }
          const semanticValidationError = validateRunAgents(persisted);
          if (semanticValidationError) {
            outcome = "invalid";
            outcomeDetail = semanticValidationError;
            return undefined;
          }
          if (!canExtendCompletedRun(persisted.status)) {
            outcome = "conflict";
            outcomeDetail = persisted.status;
            return undefined;
          }
          const targetIndex = persisted.agents.findIndex(
            (candidate) => candidate.id === agentId,
          );
          if (targetIndex < 0) {
            outcome = "agent-missing";
            return undefined;
          }
          let modelId: AppModelId;
          try {
            modelId = resolveRunModel(persisted);
          } catch {
            outcome = "invalid";
            outcomeDetail = "Unsupported research model.";
            return undefined;
          }
          if (reservation.cancelled) {
            outcome = "cancelled";
            return undefined;
          }

          const target = persisted.agents[targetIndex];
          const rerunTarget: PlannedAgent = {
            ...target,
            status: "pending",
          };
          delete rerunTarget.result;
          const agents = [...persisted.agents];
          agents[targetIndex] = rerunTarget;
          const runningRun: ResearchRun = {
            ...persisted,
            modelId,
            agents,
            status: "running",
            startedAt: new Date().toISOString(),
            actualCostUsd: agents.reduce(
              (total, current) =>
                total + (current.result?.costEstimateUsd ?? 0),
              0,
            ),
          };
          if (mode === "keep-previous") {
            const archived: PlannedAgent = JSON.parse(
              JSON.stringify(target),
            );
            runningRun.archivedAgents = [
              ...(persisted.archivedAgents ?? []),
              archived,
            ];
          }
          delete runningRun.report;
          delete runningRun.error;
          delete runningRun.completedAt;
          delete runningRun.cancelledAt;
          outcome = "started";
          return runningRun;
        });
      } catch (error) {
        releaseRunTransition(runId, reservation);
        throw error;
      }

      if (outcome === "missing") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Run not found: ${runId}` },
          { status: 404 },
        );
      }
      if (outcome === "invalid") {
        releaseRunTransition(runId, reservation);
        return invalidRunResponse(outcomeDetail);
      }
      if (outcome === "conflict") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Cannot rerun an agent while the run is ${outcomeDetail}` },
          { status: 409 },
        );
      }
      if (outcome === "agent-missing") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Agent not found: ${agentId}` },
          { status: 404 },
        );
      }
      if (outcome === "cancelled") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: "This research work was cancelled before it could start." },
          { status: 409 },
        );
      }
      const committedRun = transition.written ? transition.run : null;
      const committedTarget = committedRun?.agents.find(
        (candidate) => candidate.id === agentId,
      );
      if (
        !committedRun ||
        committedRun.status !== "running" ||
        !committedTarget
      ) {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: "Research agent could not be rerun." },
          { status: 409 },
        );
      }

      let signal: AbortSignal;
      try {
        signal = startRunCancellationScope(committedRun.id);
        if (reservation.cancelled) cancelRunScope(committedRun.id);
      } finally {
        releaseRunTransition(runId, reservation);
      }
      if (signal.aborted) {
        clearRunCancellationScope(committedRun.id, signal);
        return NextResponse.json({
          accepted: true,
          runId: committedRun.id,
        });
      }
      const hooks = makeHooks(resolveRunModel(committedRun));

      queueMicrotask(async () => {
        try {
          await runSingleAgent(
            committedRun,
            committedTarget,
            hooks,
            signal,
          );
          await finalizeRunState(committedRun, hooks, signal);
        } catch (err) {
          console.error("rerun-agent failed", err);
        } finally {
          clearRunCancellationScope(committedRun.id, signal);
        }
      });

      return NextResponse.json({ accepted: true, runId: committedRun.id });
    }

    if (action === "add-agent") {
      const agentValidationError = getPlannedAgentValidationError(body.agent);
      if (agentValidationError) {
        return invalidRunResponse(agentValidationError);
      }
      const addedAgent = body.agent as PlannedAgent;
      const reservation = reserveRunTransition(runId);
      if (!reservation) {
        return NextResponse.json(
          { error: "This research run already has active work." },
          { status: 409 },
        );
      }

      let outcome:
        | "started"
        | "missing"
        | "invalid"
        | "conflict"
        | "duplicate"
        | "cancelled" = "missing";
      let outcomeDetail = "";
      let transition;
      try {
        transition = await mutateRun(runId, (persisted) => {
          if (!persisted) {
            outcome = "missing";
            return undefined;
          }
          const runValidationError =
            getResearchRunValidationError(persisted);
          if (runValidationError) {
            outcome = "invalid";
            outcomeDetail = runValidationError;
            return undefined;
          }
          if (persisted.id !== runId) {
            outcome = "invalid";
            outcomeDetail = "Run ID does not match the request.";
            return undefined;
          }
          const semanticRunError = validateRunAgents(persisted);
          if (semanticRunError) {
            outcome = "invalid";
            outcomeDetail = semanticRunError;
            return undefined;
          }
          if (!canExtendCompletedRun(persisted.status)) {
            outcome = "conflict";
            outcomeDetail = persisted.status;
            return undefined;
          }
          if (
            persisted.agents.some(
              (candidate) => candidate.id === addedAgent.id,
            )
          ) {
            outcome = "duplicate";
            return undefined;
          }
          let modelId: AppModelId;
          try {
            modelId = resolveRunModel(persisted);
          } catch {
            outcome = "invalid";
            outcomeDetail = "Unsupported research model.";
            return undefined;
          }

          const newAgent: PlannedAgent = {
            ...addedAgent,
            status: "pending",
          };
          delete newAgent.result;
          const agents = [...persisted.agents, newAgent];
          const candidateRun: ResearchRun = {
            ...persisted,
            modelId,
            agents,
          };
          const candidateError = validateRunAgents(candidateRun);
          if (candidateError) {
            outcome = "invalid";
            outcomeDetail = candidateError;
            return undefined;
          }
          if (reservation.cancelled) {
            outcome = "cancelled";
            return undefined;
          }

          const runningRun: ResearchRun = {
            ...candidateRun,
            status: "running",
            startedAt: new Date().toISOString(),
            actualCostUsd: agents.reduce(
              (total, current) =>
                total + (current.result?.costEstimateUsd ?? 0),
              0,
            ),
          };
          delete runningRun.report;
          delete runningRun.error;
          delete runningRun.completedAt;
          delete runningRun.cancelledAt;
          outcome = "started";
          return runningRun;
        });
      } catch (error) {
        releaseRunTransition(runId, reservation);
        throw error;
      }

      if (outcome === "missing") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Run not found: ${runId}` },
          { status: 404 },
        );
      }
      if (outcome === "invalid") {
        releaseRunTransition(runId, reservation);
        return invalidRunResponse(outcomeDetail);
      }
      if (outcome === "conflict") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Cannot add an agent while the run is ${outcomeDetail}` },
          { status: 409 },
        );
      }
      if (outcome === "duplicate") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: `Agent id already in run: ${addedAgent.id}` },
          { status: 409 },
        );
      }
      if (outcome === "cancelled") {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: "This research work was cancelled before it could start." },
          { status: 409 },
        );
      }
      const committedRun = transition.written ? transition.run : null;
      const committedAgent = committedRun?.agents.find(
        (candidate) => candidate.id === addedAgent.id,
      );
      if (
        !committedRun ||
        committedRun.status !== "running" ||
        !committedAgent
      ) {
        releaseRunTransition(runId, reservation);
        return NextResponse.json(
          { error: "Research agent could not be added." },
          { status: 409 },
        );
      }

      let signal: AbortSignal;
      try {
        signal = startRunCancellationScope(committedRun.id);
        if (reservation.cancelled) cancelRunScope(committedRun.id);
      } finally {
        releaseRunTransition(runId, reservation);
      }
      if (signal.aborted) {
        clearRunCancellationScope(committedRun.id, signal);
        return NextResponse.json({
          accepted: true,
          runId: committedRun.id,
          agentId: committedAgent.id,
        });
      }
      const hooks = makeHooks(resolveRunModel(committedRun));

      queueMicrotask(async () => {
        try {
          await runSingleAgent(
            committedRun,
            committedAgent,
            hooks,
            signal,
          );
          await finalizeRunState(committedRun, hooks, signal);
        } catch (err) {
          console.error("add-agent failed", err);
        } finally {
          clearRunCancellationScope(committedRun.id, signal);
        }
      });

      return NextResponse.json({
        accepted: true,
        runId: committedRun.id,
        agentId: committedAgent.id,
      });
    }

    return invalidRunResponse("Invalid research run action.");
  } catch (err) {
    console.error("/api/research/run error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
