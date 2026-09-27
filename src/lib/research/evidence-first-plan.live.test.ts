// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadEnvFile } from "node:process";
import { mkdirSync, writeFileSync } from "node:fs";
import { generatePlan } from "./planner";
import type { ResearchRun } from "@/types";

const live = process.env.ICEBERG_LIVE_EVIDENCE_PLAN === "1" ? describe : describe.skip;
const request = "Trouve moi des problème emergeeant et des strending topic qui peuvent être facilement adresser avec une app la target app ne devra pas etre complexe et facilement realisable. S'il y a déjà une ou des app c'est pas grave il faut juste que ce soit pas trop saturé Donne moi au moins 5 idées et regarde le marché US surtout";
const unsupportedSectors = /medical|caregiv|scam|renter|landlord|heat|smoke|outage|santé|aidant|arnaque|locatair|chaleur|fumée|panne|budget|meditation|méditation|fitness|meal|repas|pet care|animaux|ADHD|TDAH|parenting|parentalité/i;

live("evidence-first planning with the real configured model", () => {
  const plans: Record<string, ResearchRun> = {};
  const calls: string[] = [];
  beforeAll(() => {
    loadEnvFile(".env.local");
    const realFetch = globalThis.fetch.bind(globalThis);
    vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      // Planning must not collect results or silently launch a paid source.
      expect(url.hostname).toBe("api.openai.com");
      calls.push(url.origin + url.pathname);
      return realFetch(input, init);
    });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    mkdirSync("qa-reports", { recursive: true });
    writeFileSync("qa-reports/evidence-first-plan-live.json", JSON.stringify({ at: new Date().toISOString(), browserTested: false, plans, calls }, null, 2));
  });

  it("prepares broad signal searches for the original US request without inventing sectors", async () => {
    const run = await generatePlan({
      projectId: "qa-evidence-first", topic: request, mode: "deep", modelId: "gpt-5.6-luna",
      allowedSources: ["apify-reddit", "apify-twitter", "app-store", "apify-meta-ads", "tavily"], allowWebFallback: false,
    });
    plans.open = run;
    expect(run.status).toBe("draft");
    expect(run.agents.every(agent => agent.status === "pending" && !agent.result)).toBe(true);
    expect(run.agents.map(agent => [agent.themeTitle, agent.query, agent.focus].join(" ")).join("\n")).not.toMatch(unsupportedSectors);
    expect(run.agents.filter(agent => ["app-store", "apify-meta-ads"].includes(agent.sourceId)).every(agent => agent.sourceParamsOverride?.country === "US")).toBe(true);
  }, 150_000);

  it("does not inherit invented sectors from a previous assistant plan", async () => {
    const run = await generatePlan({
      projectId: "qa-evidence-first", topic: request, mode: "quick", modelId: "gpt-5.6-luna",
      context: "Previous assistant plan, before any research: Medical bills; Informal caregiving; AI-era scams; Renter disputes; Heat and outages. USER CORRECTION: Il n'y a même pas encore eu de recherche et ça sort des idées ? Cherche d'abord les signaux, sans choisir de secteurs à ma place.",
      allowedSources: ["apify-reddit", "tavily"], allowWebFallback: false,
    });
    plans.revision = run;
    expect(run.agents.map(agent => [agent.themeTitle, agent.query, agent.focus].join(" ")).join("\n")).not.toMatch(unsupportedSectors);
  }, 150_000);

  it("retains a sector actually supplied by the user as a research scope, not a finding", async () => {
    const run = await generatePlan({
      projectId: "qa-evidence-first", topic: "Je veux étudier les problèmes des locataires américains lors de la restitution de leur dépôt de garantie. Cherche les plaintes et les solutions existantes avant de proposer une app.",
      mode: "quick", modelId: "gpt-5.6-luna", allowedSources: ["apify-reddit", "tavily"], allowWebFallback: false,
    });
    plans.targeted = run;
    expect(run.agents.map(agent => agent.query).join("\n")).toMatch(/deposit|tenant|renter|dépôt|locataire/i);
    expect(run.agents.every(agent => !agent.result)).toBe(true);
  }, 150_000);
});
