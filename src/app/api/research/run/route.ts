import { NextRequest, NextResponse } from "next/server";
import { readRun, writeRun } from "@/lib/research/run-store";
import { runPlan } from "@/lib/research/orchestrator";
import { analyzeAgent, synthesize } from "@/lib/research/synthesizer";
import { bootstrapSources } from "@/lib/research/sources/bootstrap";
import type { ResearchRun } from "@/types";

bootstrapSources();

interface StartBody {
  action: "start";
  runId: string;
  payload?: { run?: ResearchRun };
}

interface CancelBody {
  action: "cancel";
  runId: string;
}

type Body = StartBody | CancelBody;

export async function POST(req: NextRequest) {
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
          await runPlan(run, { analyzeAgent, synthesize });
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
