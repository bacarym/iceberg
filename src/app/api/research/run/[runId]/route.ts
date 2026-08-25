import { NextRequest, NextResponse } from "next/server";
import { readRun } from "@/lib/research/run-store";
import { maybeCleanup } from "@/lib/research/cleanup-scheduler";
import {
  getResearchRunValidationError,
  isSafeRunId,
} from "@/lib/research/validation";

function corruptRunResponse() {
  return NextResponse.json(
    { error: "Stored research run is corrupted." },
    { status: 500 },
  );
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ runId: string }> },
) {
  void maybeCleanup();
  const { runId } = await params;
  if (!isSafeRunId(runId)) {
    return NextResponse.json({ error: "Invalid runId" }, { status: 400 });
  }
  let run;
  try {
    run = await readRun(runId);
  } catch {
    return corruptRunResponse();
  }
  if (!run) {
    return NextResponse.json({ error: `Run not found: ${runId}` }, { status: 404 });
  }
  if (run.id !== runId || getResearchRunValidationError(run)) {
    return corruptRunResponse();
  }
  return NextResponse.json(run);
}
