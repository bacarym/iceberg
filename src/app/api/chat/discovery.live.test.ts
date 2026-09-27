import { afterAll, describe, expect, it, vi } from "vitest";
import { loadEnvFile } from "node:process";
import { NextRequest } from "next/server";
import { mkdirSync, writeFileSync } from "node:fs";
import { POST } from "./route";
import { generatePlan } from "@/lib/research/planner";
import { useProjectStore } from "@/store/project-store";

// Opt-in only: this exercises the real configured provider and incurs API usage.
const live = process.env.ICEBERG_LIVE_DISCOVERY === "1" ? describe : describe.skip;

live("real-provider discovery from the initial project request", () => {
  const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), browserTested: false, passed: false, model: "gpt-5.6-luna" };
  const turns: Array<Record<string, unknown>> = [];
  const providerCalls: string[] = [];

  afterAll(() => {
    vi.unstubAllGlobals();
    mkdirSync("qa-reports", { recursive: true });
    writeFileSync("qa-reports/live-discovery.json", JSON.stringify({ ...evidence, completedAt: new Date().toISOString(), turns, providerCalls }, null, 2));
  });

  it("frames the actual request, accepts sources and corrections, then prepares a constrained plan without collection", async () => {
    loadEnvFile(".env.local");
    expect(Boolean(process.env.OPENAI_API_KEY)).toBe(true);
    const realFetch = globalThis.fetch.bind(globalThis);
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      if (input === "/api/chat") {
        // Execute the application handler in-process. This does not access a
        // browser, localhost page, or production endpoint.
        return POST(new NextRequest("http://iceberg.test/api/chat", { ...init, signal: init?.signal ?? undefined }));
      }
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      expect(new URL(url).hostname).toBe("api.openai.com");
      providerCalls.push(new URL(url).origin + new URL(url).pathname);
      return realFetch(input, init);
    });
    useProjectStore.setState({ projects: [], currentProjectId: null, loadingProjectIds: [], chatErrorsByProject: {}, topic: "", isLoading: false });
    const request = "Trouve moi des problème emergeeant et des strending topic qui peuvent être facilement adresser avec une app la target app ne devra pas etre complexe et facilement realisable. S'il y a déjà une ou des app c'est pas grave il faut juste que ce soit pas trop saturé Donne moi au moins 5 idées et regarde le marché US surtout";
    useProjectStore.getState().createProject(request, "gpt-5.6-luna");

    const recordTurn = (label: string) => {
      const state = useProjectStore.getState();
      const project = state.getCurrentProject()!;
      const turn = { label, message: project.messages.at(-1)?.content, discovery: project.discovery, error: state.chatErrorsByProject[project.id] ?? null };
      turns.push(turn);
      console.info(JSON.stringify(turn));
      expect(turn.error).toBeNull();
      return project;
    };

    await useProjectStore.getState().startDiscovery();
    let project = recordTurn("Initial request");
    expect(project.discovery?.stage).toBe("choosing_sources");
    expect(project.discovery?.selectedSources).toEqual([]);
    expect(project.discovery?.brief).toMatch(/US|[ÉEée]tats.Unis|am[ée]ricain/i);
    expect(project.discovery?.brief).toMatch(/5|cinq/i);

    await useProjectStore.getState().processUserMessage("Cherche uniquement sur Reddit. Aucun secours web. Garde le marché US.");
    project = recordTurn("Source choice");
    expect(project.discovery?.stage).toBe("ready");
    expect(project.discovery?.selectedSources).toEqual(["apify-reddit"]);
    expect(project.discovery?.allowWebFallback).toBe(false);

    await useProjectStore.getState().processUserMessage("Finalement, vise la France et garde seulement Reddit. Toujours au moins cinq apps simples.");
    project = recordTurn("Scope correction");
    expect(project.discovery?.stage).toBe("ready");
    expect(project.discovery?.brief).toMatch(/France|fran[çc]ais/i);
    expect(project.discovery?.selectedSources).toEqual(["apify-reddit"]);
    expect(project.discovery?.allowWebFallback).toBe(false);

    const run = await generatePlan({
      projectId: project.id, topic: project.discovery!.brief,
      context: project.messages.map(m => `${m.role}: ${m.content}`).join("\n\n"),
      allowedSources: project.discovery!.selectedSources, allowWebFallback: false,
      mode: "deep", modelId: project.modelId,
    });
    evidence.plan = { status: run.status, topic: run.topic, allowedSources: run.allowedSources, agents: run.agents.map(a => ({ source: a.sourceId, query: a.query, focus: a.focus })) };
    expect(run.status).toBe("draft");
    expect(run.agents.length).toBeGreaterThan(0);
    expect(run.agents.every(agent => agent.sourceId === "apify-reddit")).toBe(true);
    console.info(JSON.stringify({ label: "Prepared plan", ...evidence.plan as object }));

    useProjectStore.getState().createProject("Aide-moi avec mon projet.", "gpt-5.6-luna");
    await useProjectStore.getState().startDiscovery();
    project = recordTurn("Ambiguous request");
    expect(project.discovery?.stage).toBe("clarifying");
    expect(project.discovery?.selectedSources).toEqual([]);
    expect(project.currentPhase).toBe("ideation");
    expect(providerCalls.length).toBeGreaterThanOrEqual(5);
    evidence.passed = true;
  }, 240_000);
});
