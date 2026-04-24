const BASE = process.env.SMOKE_BASE ?? "http://localhost:3000";

async function main() {
  console.log("→ POST /api/research/plan");
  const planRes = await fetch(`${BASE}/api/research/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: "smoke_" + Date.now(),
      topic: "Ledger hardware wallet problems",
      mode: "quick",
    }),
  });
  if (!planRes.ok) {
    console.error("plan failed:", planRes.status, await planRes.text());
    process.exit(1);
  }
  const { run } = await planRes.json();
  console.log("✓ plan generated:", run.id, "with", run.agents.length, "agents");

  console.log("→ POST /api/research/run (start)");
  const startRes = await fetch(`${BASE}/api/research/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start", runId: run.id, payload: { run } }),
  });
  if (!startRes.ok) {
    console.error("start failed:", startRes.status, await startRes.text());
    process.exit(1);
  }
  console.log("✓ run started, polling status…");

  const start = Date.now();
  while (Date.now() - start < 5 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await fetch(`${BASE}/api/research/run/${run.id}`);
    if (!s.ok) {
      console.error("status fetch failed:", s.status);
      continue;
    }
    const current = await s.json();
    console.log(
      `  status=${current.status}  agents=${current.agents.map((a) => `${a.emoji}${a.status.slice(0, 3)}`).join(" ")}`,
    );
    if (["done", "partial", "failed"].includes(current.status)) {
      console.log("✓ terminal status:", current.status);
      console.log("  topProblems:", current.report?.topProblems?.length ?? 0);
      return;
    }
  }
  console.error("⛔ timed out waiting for run");
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
