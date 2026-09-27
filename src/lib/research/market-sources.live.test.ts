// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { loadEnvFile } from "node:process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/chat/route";
import { createAppStoreSource } from "./sources/app-store";
import { createApifyMetaAdsSource } from "./sources/apify-meta-ads";
import { generatePlan } from "./planner";
import { analyzeAgent, synthesize } from "./synthesizer";
import type { SourceFetchResult } from "./sources/types";
import type { DiscoveryState, PlannedAgent, ResearchRun } from "@/types";

// Voluntary real provider calls, including a paid Apify run capped at $0.50.
const live = process.env.ICEBERG_LIVE_MARKET_SOURCES === "1" ? describe : describe.skip;

live("App Store and Meta Ads real provider verification", () => {
  const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), browserTested: false };
  const collected: Partial<Record<"apps" | "reviews" | "meta", SourceFetchResult>> = {};
  beforeAll(() => {
    loadEnvFile(".env.local");
    if (process.env.ICEBERG_LIVE_REUSE_COLLECTED === "1") {
      const previous = JSON.parse(readFileSync("qa-reports/market-sources-live.json", "utf8"));
      Object.assign(evidence, { reusedCollectedAt: previous.completedAt, apps: previous.apps, reviews: previous.reviews, meta: previous.meta, metaTargetApps: previous.metaTargetApps, discovery: previous.discovery, plan: previous.plan });
      collected.apps = previous.apps;
      collected.reviews = previous.reviews;
      collected.meta = previous.meta;
    }
  });
  const saveEvidence = () => {
    mkdirSync("qa-reports", { recursive: true });
    writeFileSync("qa-reports/market-sources-live.json", JSON.stringify({ ...evidence, updatedAt: new Date().toISOString() }, null, 2));
  };
  afterEach(saveEvidence);
  afterAll(() => { evidence.completedAt = new Date().toISOString(); saveEvidence(); });

  it("retrieves actual French App Store listings", async () => {
    const params = { query: "méditation", maxItems: 3, extraParams: { country: "FR", method: "apps" } };
    const result = await createAppStoreSource().fetch(params);
    collected.apps = result;
    evidence.apps = { params, ...result };
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.length).toBeLessThanOrEqual(3);
    expect(result.items.every(item => item.sourceId === "app-store" && item.meta?.country === "FR" && item.meta?.appId)).toBe(true);
    expect(result.costUsd).toBe(0);
    evidence.appsPassed = true;
  }, 30_000);

  it("retrieves real recent user reviews with provenance", async () => {
    const params = { query: "Headspace", maxItems: 5, extraParams: { country: "US", method: "reviews" } };
    const result = await createAppStoreSource().fetch(params);
    collected.reviews = result;
    evidence.reviews = { params, ...result };
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.length).toBeLessThanOrEqual(5);
    expect(result.items.every(item => item.content.trim() && item.meta?.appId && item.meta?.reviewId)).toBe(true);
    evidence.reviewsPassed = true;
  }, 60_000);

  it("retrieves up to five actual Meta ads through the AppScout provider", async () => {
    const reuseMeta = process.env.ICEBERG_LIVE_REUSE_META === "1";
    const targetApps = reuseMeta && evidence.metaTargetApps
      ? evidence.metaTargetApps as SourceFetchResult
      : await createAppStoreSource().fetch({ query: "Duolingo", maxItems: 3, extraParams: { country: "US", method: "apps" } });
    evidence.metaTargetApps = targetApps;
    const targetIds = targetApps.items.filter(item => item.author?.toLowerCase().includes("duolingo")).map(item => String(item.meta?.appId));
    const params = { query: "Duolingo", maxItems: 5, extraParams: { country: "US" } };
    const result = reuseMeta && collected.meta ? collected.meta : await createApifyMetaAdsSource().fetch(params);
    evidence.metaReused = reuseMeta;
    collected.meta = result;
    evidence.meta = { params, ...result };
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.length).toBeLessThanOrEqual(5);
    expect(result.items.every(item => item.sourceId === "apify-meta-ads" && new URL(item.url).pathname === "/ads/library/")).toBe(true);
    expect(result.items.some(item => (item.meta?.landingUrls as string[] | undefined)?.some(url => {
      const { hostname, pathname, searchParams } = new URL(url);
      return hostname === "duolingo.com" || hostname.endsWith(".duolingo.com") ||
        (["apps.apple.com", "itunes.apple.com"].includes(hostname) && targetIds.some(id => new RegExp(`/id${id}(?:/|$)`).test(pathname))) ||
        // Confirmed against Duolingo's official Google Play listing, 2026-09-27.
        (hostname === "play.google.com" && pathname === "/store/apps/details" && searchParams.get("id") === "com.duolingo");
    }))).toBe(true);
    expect(result.costUsd).toBeLessThanOrEqual(0.5);
    evidence.metaPassed = true;
  }, 210_000);

  it("uses the chosen sources and current country through real discovery and planning", async () => {
    const response = await POST(new NextRequest("http://iceberg.test/api/chat", {
      method: "POST",
      body: JSON.stringify({ phase: "ideation", modelId: "gpt-5.6-luna", messages: [{ role: "user", content: "Trouve au moins cinq idées d’apps simples pour la France avec une concurrence accessible. Cherche uniquement dans l’App Store et Meta Ads, sans secours web. Prépare le plan avant toute collecte." }] }),
    }));
    const body = await response.json();
    evidence.discovery = body;
    expect(response.status).toBe(200);
    const discovery = body.discovery as DiscoveryState;
    expect(discovery.stage).toBe("ready");
    expect(new Set(discovery.selectedSources)).toEqual(new Set(["app-store", "apify-meta-ads"]));
    expect(discovery.allowWebFallback).toBe(false);
    const plan = await generatePlan({ projectId: "qa-market-sources", topic: discovery.brief, context: "Marché France. App Store et Meta Ads uniquement. Aucun secours web.", mode: "quick", modelId: "gpt-5.6-luna", allowedSources: discovery.selectedSources, allowWebFallback: false });
    evidence.plan = plan;
    expect(plan.status).toBe("draft");
    expect(new Set(plan.agents.map(agent => agent.sourceId))).toEqual(new Set(["app-store", "apify-meta-ads"]));
    expect(plan.agents.every(agent => agent.sourceParamsOverride?.country === "FR")).toBe(true);
    evidence.planPassed = true;
  }, 150_000);

  it("analyzes the collected evidence and produces a real report without promotional user quotes", async () => {
    const configs = [
      { key: "apps" as const, sourceId: "app-store" as const, agentDefId: "app-store-competitors", method: "apps", country: "FR" },
      { key: "reviews" as const, sourceId: "app-store" as const, agentDefId: "app-store-reviews", method: "reviews", country: "US" },
      { key: "meta" as const, sourceId: "apify-meta-ads" as const, agentDefId: "meta-ads-offers", method: undefined, country: "US" },
    ];
    const agents: PlannedAgent[] = await Promise.all(configs.map(async (config) => {
      const data = collected[config.key];
      expect(data?.items.length).toBeGreaterThan(0);
      const agent: PlannedAgent = {
        id: `qa-${config.key}`, agentDefId: config.agentDefId, name: config.key, emoji: "🔎",
        sourceId: config.sourceId, query: config.key === "apps" ? "méditation" : config.key === "meta" ? "Duolingo" : "Headspace",
        focus: "Repérer des pistes d’apps simples à partir des besoins, offres et alternatives observés. Distinguer avis clients, offres existantes et promesses publicitaires, sans mélanger les secteurs.",
        status: "done", addedAt: new Date().toISOString(), sourceParamsOverride: { method: config.method, country: config.country },
        result: { items: data!.items, itemsCount: data!.items.length, durationMs: data!.durationMs, costEstimateUsd: data!.costUsd, warnings: data!.warnings },
      };
      agent.result!.analysis = await analyzeAgent(agent, data!.items, "gpt-5.6-luna");
      evidence[`analysis-${config.key}`] = agent.result!.analysis;
      saveEvidence();
      if (config.method !== "reviews") expect(agent.result!.analysis?.userQuotes).toEqual([]);
      return agent;
    }));
    const run: ResearchRun = {
      id: "qa-market-report", projectId: "qa-market-sources", topic: "Des pistes d’apps simples à partir des offres et besoins observés",
      context: "Échantillon limité : fiches App Store françaises, avis et publicités américains. Ne pas extrapoler au marché complet.",
      mode: "quick", modelId: "gpt-5.6-luna", status: "running", agents, estimatedCostUsd: 0.5, createdAt: new Date().toISOString(),
    };
    const report = await synthesize(run);
    evidence.analysisAgents = agents;
    evidence.report = report;
    expect(report.stats.agentCount).toBe(3);
    expect(report.topProblems.length).toBeGreaterThan(0);
    const reviewQuotes = agents.find(agent => agent.id === "qa-reviews")!.result!.analysis!.userQuotes.map(quote => quote.text);
    expect(report.topProblems.every(problem => !problem.quote || reviewQuotes.includes(problem.quote))).toBe(true);
    evidence.reportPassed = true;
  }, 240_000);
});
