import { NextRequest, NextResponse } from "next/server";
import { readRun } from "@/lib/research/run-store";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ runId: string }> },
) {
  const { runId } = await params;
  if (!runId) {
    return NextResponse.json({ error: "Missing runId" }, { status: 400 });
  }
  const run = await readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `Run not found: ${runId}` }, { status: 404 });
  }
  return NextResponse.json(run);
}
