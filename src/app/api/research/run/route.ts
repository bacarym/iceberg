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

type Body = StartBody;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    if (!body.runId || !body.action) {
      return NextResponse.json({ error: "Missing runId or action" }, { status: 400 });
    }

    if (body.action !== "start") {
      return NextResponse.json(
        { error: `Action not yet supported in M1: ${body.action}` },
        { status: 501 },
      );
    }

    const run = body.payload?.run ?? (await readRun(body.runId));
    if (!run) {
      return NextResponse.json({ error: `Run not found: ${body.runId}` }, { status: 404 });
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
  } catch (err) {
    console.error("/api/research/run error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
