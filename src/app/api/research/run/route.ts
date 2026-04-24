import { NextRequest, NextResponse } from "next/server";
import { readRun, writeRun } from "@/lib/research/run-store";
import {
  runPlan,
  runSingleAgent,
  finalizeRunState,
} from "@/lib/research/orchestrator";
import { analyzeAgent, synthesize } from "@/lib/research/synthesizer";
import { bootstrapSources } from "@/lib/research/sources/bootstrap";
import { maybeCleanup } from "@/lib/research/cleanup-scheduler";
import type { PlannedAgent, ResearchRun } from "@/types";

bootstrapSources();

const hooks = { analyzeAgent, synthesize };

interface StartBody {
  action: "start";
  runId: string;
  payload?: { run?: ResearchRun };
}

interface CancelBody {
  action: "cancel";
  runId: string;
}

interface RerunAgentBody {
  action: "rerun-agent";
  runId: string;
  agentId: string;
  mode?: "replace" | "keep-previous";
}

interface AddAgentBody {
  action: "add-agent";
  runId: string;
  agent: PlannedAgent;
}

type Body = StartBody | CancelBody | RerunAgentBody | AddAgentBody;

export async function POST(req: NextRequest) {
  // Best-effort opportunistic cleanup of stale runs on disk.
  void maybeCleanup();
  try {
    const body = (await req.json()) as Body;
    if (!body.runId || !body.action) {
      return NextResponse.json({ error: "Missing runId or action" }, { status: 400 });
    }

    if (body.action === "start") {
      const start = body as StartBody;
      const run = start.payload?.run ?? (await readRun(start.runId));
      if (!run) {
        return NextResponse.json(
          { error: `Run not found: ${start.runId}` },
          { status: 404 },
        );
      }

      await writeRun(run);

      queueMicrotask(async () => {
        try {
          await runPlan(run, hooks);
        } catch (err) {
          console.error("runPlan failed", err);
        }
      });

      return NextResponse.json({ accepted: true, runId: run.id });
    }

    if (body.action === "cancel") {
      const existing = await readRun(body.runId);
      if (!existing) {
        return NextResponse.json(
          { error: `Run not found: ${body.runId}` },
          { status: 404 },
        );
      }
      // Terminal runs cannot be cancelled
      if (
        existing.status === "done" ||
        existing.status === "failed" ||
        existing.status === "cancelled"
      ) {
        return NextResponse.json(
          { error: `Run already terminal: ${existing.status}` },
          { status: 409 },
        );
      }
      // Mark pending agents as skipped; preserve any already-done/running.
      existing.agents = existing.agents.map((a) =>
        a.status === "pending" ? { ...a, status: "skipped" } : a,
      );
      existing.status = "cancelled";
      existing.cancelledAt = new Date().toISOString();
      await writeRun(existing);
      return NextResponse.json({ accepted: true, runId: existing.id });
    }

    if (body.action === "rerun-agent") {
      const rerun = body as RerunAgentBody;
      if (!rerun.agentId) {
        return NextResponse.json(
          { error: "Missing agentId for rerun-agent" },
          { status: 400 },
        );
      }
      const existing = await readRun(rerun.runId);
      if (!existing) {
        return NextResponse.json(
          { error: `Run not found: ${rerun.runId}` },
          { status: 404 },
        );
      }
      if (existing.status === "running") {
        return NextResponse.json(
          { error: "Cannot rerun while the run is still running" },
          { status: 409 },
        );
      }
      const target = existing.agents.find((a) => a.id === rerun.agentId);
      if (!target) {
        return NextResponse.json(
          { error: `Agent not found: ${rerun.agentId}` },
          { status: 404 },
        );
      }

      const mode = rerun.mode ?? "replace";
      if (mode === "keep-previous") {
        // Archive a snapshot (deep-ish clone — PlannedAgent is plain JSON).
        const archived: PlannedAgent = JSON.parse(JSON.stringify(target));
        existing.archivedAgents = [...(existing.archivedAgents ?? []), archived];
      }

      target.status = "pending";
      delete target.result;

      existing.status = "running";
      delete existing.completedAt;
      await writeRun(existing);

      queueMicrotask(async () => {
        try {
          await runSingleAgent(existing, target, hooks);
          await finalizeRunState(existing, hooks);
        } catch (err) {
          console.error("rerun-agent failed", err);
        }
      });

      return NextResponse.json({ accepted: true, runId: existing.id });
    }

    if (body.action === "add-agent") {
      const add = body as AddAgentBody;
      if (!add.agent || !add.agent.id) {
        return NextResponse.json(
          { error: "Missing agent or agent.id for add-agent" },
          { status: 400 },
        );
      }
      const existing = await readRun(add.runId);
      if (!existing) {
        return NextResponse.json(
          { error: `Run not found: ${add.runId}` },
          { status: 404 },
        );
      }
      if (existing.status === "running") {
        return NextResponse.json(
          { error: "Cannot add an agent while the run is still running" },
          { status: 409 },
        );
      }
      if (existing.agents.some((a) => a.id === add.agent.id)) {
        return NextResponse.json(
          { error: `Agent id already in run: ${add.agent.id}` },
          { status: 409 },
        );
      }

      const newAgent: PlannedAgent = {
        ...add.agent,
        status: "pending",
        addedAt: add.agent.addedAt || new Date().toISOString(),
      };
      delete newAgent.result;

      existing.agents = [...existing.agents, newAgent];
      existing.status = "running";
      delete existing.completedAt;
      await writeRun(existing);

      queueMicrotask(async () => {
        try {
          await runSingleAgent(existing, newAgent, hooks);
          await finalizeRunState(existing, hooks);
        } catch (err) {
          console.error("add-agent failed", err);
        }
      });

      return NextResponse.json({
        accepted: true,
        runId: existing.id,
        agentId: newAgent.id,
      });
    }

    return NextResponse.json(
      { error: `Action not yet supported: ${(body as { action: string }).action}` },
      { status: 501 },
    );
  } catch (err) {
    console.error("/api/research/run error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
