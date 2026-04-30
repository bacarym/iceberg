#!/usr/bin/env node
// E2E runner for the QA session 2026-04-24 (Research v2 M3 + Solution refactor).
// Run with: node scripts/qa-e2e-runner.mjs [--lane=1|2|all]

import { writeFile, mkdir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const RUNS_DIR = resolve(process.cwd(), ".runs");
const LANE = (process.argv.find((a) => a.startsWith("--lane="))?.split("=")[1] ?? "all").toLowerCase();

const results = [];
let passCount = 0;
let failCount = 0;

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

function record(id, name, status, detail) {
  results.push({ id, name, status, detail });
  if (status === "PASS") passCount++;
  else failCount++;
  const icon = status === "PASS" ? "✓" : "✗";
  log(`${icon} ${id} ${name} — ${status}${detail ? ` — ${detail}` : ""}`);
}

async function getJSON(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, text, json, headers: res.headers };
}

async function getRaw(path, init = {}) {
  // For redirect-aware checks: do not auto-follow.
  const res = await fetch(`${BASE}${path}`, { redirect: "manual", ...init });
  const text = await res.text();
  return { status: res.status, text, location: res.headers.get("location") };
}

async function seedRun(run) {
  await mkdir(RUNS_DIR, { recursive: true });
  await writeFile(join(RUNS_DIR, `${run.id}.json`), JSON.stringify(run, null, 2));
}

async function readRunFile(runId) {
  const p = join(RUNS_DIR, `${runId}.json`);
  const { readFile } = await import("node:fs/promises");
  const content = await readFile(p, "utf-8");
  return JSON.parse(content);
}

async function cleanupSeededRuns(ids) {
  for (const id of ids) {
    try { await unlink(join(RUNS_DIR, `${id}.json`)); } catch { /* ignore */ }
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---------- LANE 1 ----------
async function runLane1() {
  log("\n=== LANE 1 — Smoke serveur + API contract ===\n");

  // T1: GET / → 307 redirect to /dashboard (no more landing)
  {
    const t0 = Date.now();
    const r = await getRaw("/");
    const dur = Date.now() - t0;
    const ok = (r.status === 307 || r.status === 308) && (r.location === "/dashboard" || r.location === `${BASE}/dashboard`);
    if (ok) record("T1", "GET / → redirect /dashboard", "PASS", `${r.status} → ${r.location} in ${dur}ms`);
    else record("T1", "GET / → redirect /dashboard", "FAIL", `status=${r.status} location=${r.location}`);
  }

  // T2: GET /login → 404 (route deleted)
  {
    const r = await getRaw("/login");
    if (r.status === 404) record("T2", "GET /login → 404", "PASS", "404");
    else record("T2", "GET /login → 404", "FAIL", `got ${r.status}, body ${r.text.length}B`);
  }

  // T3: GET /dashboard → 200 + HTML body
  {
    const t0 = Date.now();
    const { status, text } = await getJSON("/dashboard");
    const dur = Date.now() - t0;
    if (status === 200 && text.length > 100) record("T3", "GET /dashboard", "PASS", `${status} in ${dur}ms (${text.length}B)`);
    else record("T3", "GET /dashboard", "FAIL", `got ${status}, body ${text.length}B`);
  }

  // T4: GET /app/{fakeId} → 200 (project page is client-rendered, doesn't validate id server-side)
  {
    const t0 = Date.now();
    const { status, text } = await getJSON("/app/qa_fake_id_zzz");
    const dur = Date.now() - t0;
    if (status === 200 && text.length > 100) record("T4", "GET /app/{fakeId}", "PASS", `${status} in ${dur}ms (${text.length}B)`);
    else record("T4", "GET /app/{fakeId}", "FAIL", `got ${status}, body ${text.length}B`);
  }

  const seededIds = [];

  // Test 4: POST /api/research/run with non-existent runId → 404
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", runId: "does_not_exist_xyz" }),
    });
    if (r.status === 404) record("T5", "POST start {runId inexistant}", "PASS", "404");
    else record("T5", "POST start {runId inexistant}", "FAIL", `got ${r.status}: ${r.text}`);
  }

  // Seed a "done" run for rerun-agent / add-agent success tests
  const doneRunId = "qa_done_run_1";
  seededIds.push(doneRunId);
  await seedRun({
    id: doneRunId,
    projectId: "qa_proj",
    topic: "QA fixture",
    mode: "quick",
    status: "done",
    agents: [
      {
        id: "agent_a",
        agentDefId: "complaints-reddit",
        name: "Reddit complaints",
        emoji: "🔴",
        sourceId: "tavily",
        query: "fitness trackers complaints site:reddit.com",
        focus: "complaints",
        status: "done",
        addedAt: new Date().toISOString(),
        result: {
          itemsCount: 3,
          durationMs: 1200,
          costEstimateUsd: 0.01,
          items: [],
          warnings: [],
        },
      },
    ],
    estimatedCostUsd: 0.05,
    actualCostUsd: 0.01,
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  });

  // Test 5: rerun-agent with non-existent agentId → 404
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rerun-agent", runId: doneRunId, agentId: "ghost_agent" }),
    });
    if (r.status === 404) record("T6", "rerun-agent {agentId inexistant}", "PASS", "404");
    else record("T6", "rerun-agent {agentId inexistant}", "FAIL", `got ${r.status}: ${r.text}`);
  }

  // Seed a "running" run for 409 test
  const runningRunId = "qa_running_run_1";
  seededIds.push(runningRunId);
  await seedRun({
    id: runningRunId,
    projectId: "qa_proj",
    topic: "QA fixture running",
    mode: "quick",
    status: "running",
    agents: [
      {
        id: "agent_b",
        agentDefId: "complaints-reddit",
        name: "Reddit complaints",
        emoji: "🔴",
        sourceId: "tavily",
        query: "anything",
        focus: "focus",
        status: "running",
        addedAt: new Date().toISOString(),
      },
    ],
    estimatedCostUsd: 0.05,
    createdAt: new Date().toISOString(),
  });

  // Test 6: rerun-agent on "running" run → 409
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rerun-agent", runId: runningRunId, agentId: "agent_b" }),
    });
    if (r.status === 409) record("T7", "rerun-agent on status=running", "PASS", "409");
    else record("T7", "rerun-agent on status=running", "FAIL", `got ${r.status}: ${r.text}`);
  }

  // Test 7: rerun-agent success → 200 + immediate reset of target agent to pending (before microtask)
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rerun-agent", runId: doneRunId, agentId: "agent_a", mode: "keep-previous" }),
    });
    if (r.status !== 200) {
      record("T8", "rerun-agent success (keep-previous)", "FAIL", `got ${r.status}: ${r.text}`);
    } else {
      // Read the persisted run — should have archivedAgents populated + status != "done"
      await sleep(50); // tiny wait for file write
      try {
        const run = await readRunFile(doneRunId);
        const archiveOK = Array.isArray(run.archivedAgents) && run.archivedAgents.length >= 1 && run.archivedAgents[0].id === "agent_a";
        const statusOK = run.status === "running";
        if (archiveOK && statusOK) {
          record("T8", "rerun-agent success (keep-previous)", "PASS", `200, archive=1, status=running`);
        } else {
          record("T8", "rerun-agent success (keep-previous)", "FAIL", `archive=${run.archivedAgents?.length ?? 0}, status=${run.status}`);
        }
      } catch (e) {
        record("T8", "rerun-agent success (keep-previous)", "FAIL", `read run failed: ${e.message}`);
      }
    }
  }

  // Seed another "done" run for add-agent tests (the previous one is now "running" after T7)
  const doneRunId2 = "qa_done_run_2";
  seededIds.push(doneRunId2);
  await seedRun({
    id: doneRunId2,
    projectId: "qa_proj",
    topic: "QA fixture 2",
    mode: "quick",
    status: "done",
    agents: [
      {
        id: "agent_existing",
        agentDefId: "x",
        name: "X",
        emoji: "🔵",
        sourceId: "tavily",
        query: "q",
        focus: "f",
        status: "done",
        addedAt: new Date().toISOString(),
        result: { itemsCount: 1, durationMs: 100, costEstimateUsd: 0, items: [], warnings: [] },
      },
    ],
    estimatedCostUsd: 0.05,
    actualCostUsd: 0,
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  });

  // Test 8: add-agent with duplicate id → 409
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add-agent",
        runId: doneRunId2,
        agent: {
          id: "agent_existing",
          agentDefId: "y",
          name: "dup",
          emoji: "🟡",
          sourceId: "tavily",
          query: "q",
          focus: "f",
          status: "pending",
          addedAt: new Date().toISOString(),
        },
      }),
    });
    if (r.status === 409) record("T9", "add-agent {id dupliqué}", "PASS", "409");
    else record("T9", "add-agent {id dupliqué}", "FAIL", `got ${r.status}: ${r.text}`);
  }

  // Test 9: add-agent success → 200 + agent appended
  {
    const r = await getJSON("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add-agent",
        runId: doneRunId2,
        agent: {
          id: "agent_new_zzz",
          agentDefId: "y",
          name: "New",
          emoji: "🟢",
          sourceId: "tavily",
          query: "q",
          focus: "f",
          status: "pending",
          addedAt: new Date().toISOString(),
        },
      }),
    });
    if (r.status !== 200) {
      record("T10", "add-agent {new}", "FAIL", `got ${r.status}: ${r.text}`);
    } else {
      await sleep(50);
      try {
        const run = await readRunFile(doneRunId2);
        const added = run.agents.find((a) => a.id === "agent_new_zzz");
        if (added && run.status === "running") {
          record("T10", "add-agent {new}", "PASS", `200, agent appended, status=running`);
        } else {
          record("T10", "add-agent {new}", "FAIL", `added=${!!added}, status=${run.status}`);
        }
      } catch (e) {
        record("T10", "add-agent {new}", "FAIL", `read run failed: ${e.message}`);
      }
    }
  }

  // T12: POST /api/solution/welcome — endpoint not covered in previous runs
  {
    const r = await getJSON("/api/solution/welcome", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "QA Welcome Test",
        topic: "fitness trackers for seniors",
      }),
    });
    if (r.status === 200 && (r.json?.message?.length ?? 0) > 20) {
      record("T12", "POST /api/solution/welcome", "PASS", `${r.json.message.length} chars`);
    } else {
      record("T12", "POST /api/solution/welcome", "FAIL", `${r.status}: ${r.text.slice(0, 200)}`);
    }
  }

  // Cleanup seeded fixtures after we're done with them
  // (give microtasks a moment to finish so we don't delete mid-write)
  await sleep(500);
  await cleanupSeededRuns(seededIds);
}

// ---------- LANE 2 — FLOW LLM ----------
async function runLane2() {
  log("\n=== LANE 2 — Flow LLM complet (~$0.40, ~2-3 min) ===\n");

  const projectId = `qa_e2e_${Date.now()}`;
  const topic = "fitness trackers for seniors";

  // Step 1: welcome
  log("[step 1/8] POST /api/chat (welcome)...");
  const welcome = await getJSON("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [], topic }),
  });
  if (welcome.status !== 200 || !welcome.json?.message) {
    record("T11.1", "welcome chat", "FAIL", `${welcome.status}: ${welcome.text.slice(0, 200)}`);
    return;
  }
  record("T11.1", "welcome chat", "PASS", `${welcome.json.message.length} chars`);

  // Step 2: user ideation message
  log("[step 2/8] POST /api/chat (ideation)...");
  const ideation = await getJSON("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [
        { role: "assistant", content: welcome.json.message },
        { role: "user", content: "I want to help seniors who have trouble using modern fitness trackers because the UI is too small." },
      ],
      topic,
      phase: "ideation",
    }),
  });
  if (ideation.status !== 200 || !ideation.json?.message) {
    record("T11.2", "chat ideation", "FAIL", `${ideation.status}: ${ideation.text.slice(0, 200)}`);
    return;
  }
  record("T11.2", "chat ideation", "PASS", `${ideation.json.message.length} chars`);

  // Step 3: POST /api/research/plan → draft run
  log("[step 3/8] POST /api/research/plan...");
  const plan = await getJSON("/api/research/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      topic,
      mode: "quick",
    }),
  });
  if (plan.status !== 200 || !plan.json?.run || !Array.isArray(plan.json.run.agents)) {
    record("T11.3", "research plan", "FAIL", `${plan.status}: ${plan.text.slice(0, 200)}`);
    return;
  }
  const planned = plan.json.run;
  record("T11.3", "research plan", "PASS", `${planned.agents.length} agents, estUSD=${planned.estimatedCostUsd}`);

  // Step 4: start the run
  log("[step 4/8] POST /api/research/run {start}...");
  const startR = await getJSON("/api/research/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start", runId: planned.id, payload: { run: planned } }),
  });
  if (startR.status !== 200 || !startR.json?.accepted) {
    record("T11.4", "research start", "FAIL", `${startR.status}: ${startR.text.slice(0, 200)}`);
    return;
  }
  record("T11.4", "research start", "PASS", `accepted ${planned.id}`);

  // Step 5: poll until terminal
  log("[step 5/8] polling /api/research/run/[runId]...");
  const t0 = Date.now();
  let finalRun = null;
  while (Date.now() - t0 < 180_000) {
    const pr = await getJSON(`/api/research/run/${planned.id}`);
    // Route returns the run object directly (not wrapped).
    if (pr.status !== 200 || !pr.json?.id) {
      record("T11.5", "research polling", "FAIL", `${pr.status}: ${pr.text.slice(0, 200)}`);
      return;
    }
    const r = pr.json;
    if (["done", "partial", "failed", "cancelled"].includes(r.status)) {
      finalRun = r;
      break;
    }
    await sleep(3000);
  }
  if (!finalRun) {
    record("T11.5", "research polling", "FAIL", `timeout after 120s`);
    return;
  }
  const doneCount = finalRun.agents.filter((a) => a.status === "done").length;
  if (finalRun.status === "failed" || doneCount === 0) {
    record("T11.5", "research polling", "FAIL", `status=${finalRun.status} doneCount=${doneCount}`);
    return;
  }
  record("T11.5", "research polling", "PASS", `status=${finalRun.status} doneCount=${doneCount}/${finalRun.agents.length} in ${Math.round((Date.now() - t0) / 1000)}s`);

  // Step 6: solution analyze (first user message in solution phase)
  log("[step 6/8] POST /api/solution/analyze...");
  const analyze = await getJSON("/api/solution/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [
        { role: "user", content: "Let's work on this — I want to target seniors 60+ who struggle with small UI." },
      ],
      currentState: null,
      researchContext: {
        researchReport: finalRun.report
          ? {
              title: finalRun.report.title,
              fullReport: finalRun.report.report,
              topProblems: finalRun.report.topProblems,
              insights: finalRun.report.insights,
              agents: [],
              stats: finalRun.report.stats,
            }
          : undefined,
      },
    }),
  });
  if (analyze.status !== 200 || !analyze.json?.message) {
    record("T11.6", "solution analyze", "FAIL", `${analyze.status}: ${analyze.text.slice(0, 200)}`);
    return;
  }
  record("T11.6", "solution analyze", "PASS", `${analyze.json.message.length} chars, state?=${!!analyze.json.state}`);

  // Step 7: solution brief (minimal productSpec fixture — we're testing the route, not the spec quality)
  log("[step 7/8] POST /api/solution/brief...");
  const productSpec = {
    strategy: {
      customer: "Seniors 60+",
      businessModel: "Direct-to-consumer hardware + subscription",
      uniqueValue: "Fitness tracker with senior-first UI",
    },
    coreMechanics: {
      flow: "Onboard → wear → daily check-in → weekly summary",
      dataCollected: "Steps, heart rate, sleep",
      primaryOutput: "Daily health nudges",
    },
    userExperience: {
      format: "Wristband + companion mobile app",
      effort: "5 min / day",
      retentionHook: "Weekly progress reports emailed",
    },
    resultsAndTrust: {
      display: "Large-text daily summary on app home",
      proofPoints: "Clinical validation partnership",
      trustSignals: "Doctor-endorsed",
    },
    measurement: {
      keyMetrics: "DAU, weekly wear hours, check-in completion",
      successCriteria: "50% DAU at 30 days",
      iteration: "Monthly UX reviews based on retention cohorts",
    },
  };
  const brief = await getJSON("/api/solution/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      projectName: "Seniors Fit Pilot",
      productSpec,
      researchReport: finalRun.report,
    }),
  });
  if (brief.status !== 200 || !brief.json?.brief?.markdown) {
    record("T11.7", "solution brief", "FAIL", `${brief.status}: ${brief.text.slice(0, 200)}`);
    // Continue to scoping with derived fixture features to still cover the route
  } else {
  const b = brief.json.brief;
  const briefOK =
    typeof b.executiveSummary === "string" &&
    Array.isArray(b.personas) && b.personas.length > 0 &&
    Array.isArray(b.mvpFeatures) && b.mvpFeatures.length > 0 &&
    b.markdown.includes("Build Brief");
  if (!briefOK) {
    record("T11.7", "solution brief", "FAIL", `shape invalid: personas=${b.personas?.length} features=${b.mvpFeatures?.length} md=${b.markdown?.length}`);
    return;
  }
  record("T11.7", "solution brief", "PASS", `personas=${b.personas.length}, features=${b.mvpFeatures.length}, md=${b.markdown.length}B`);
  }

  // Step 8: solution scoping (uses derived features from productSpec when brief is unavailable)
  log("[step 8/8] POST /api/solution/scoping...");
  const scoping = await getJSON("/api/solution/scoping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      projectName: "Seniors Fit Pilot",
      productSpec,
      // omit mvpFeatures — let the route derive minimal features from spec
    }),
  });
  if (scoping.status !== 200 || !scoping.json?.backlog?.stories) {
    record("T11.8", "solution scoping", "FAIL", `${scoping.status}: ${scoping.text.slice(0, 200)}`);
    return;
  }
  const stories = scoping.json.backlog.stories;
  if (stories.length < 5 || stories.length > 15) {
    record("T11.8", "solution scoping", "FAIL", `stories=${stories.length} (expected 5-15 per new parser)`);
    return;
  }
  record("T11.8", "solution scoping", "PASS", `${stories.length} stories (in 5-15 range)`);
}

// ---------- MAIN ----------
async function main() {
  const t0 = Date.now();
  if (LANE === "1" || LANE === "all") await runLane1();
  if (LANE === "2" || LANE === "all") await runLane2();
  const dur = Math.round((Date.now() - t0) / 1000);

  log(`\n========== SUMMARY ==========`);
  log(`Total: ${passCount + failCount} tests — PASS ${passCount}, FAIL ${failCount} in ${dur}s\n`);
  if (failCount > 0) {
    log("Failures:");
    for (const r of results.filter((x) => x.status !== "PASS")) {
      log(`  ✗ ${r.id} ${r.name} — ${r.detail}`);
    }
  }
  process.exit(failCount === 0 ? 0 : 1);
}

main().catch((e) => {
  log(`RUNNER CRASH: ${e.stack || e.message}`);
  process.exit(2);
});
