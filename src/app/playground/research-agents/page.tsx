"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ResearchBoardPhase,
  ThemeAgentCard,
} from "@/components/chat/research-theme-board";
import {
  ResearchThemeBoard,
  applySourceProgress,
  buildResearchProgress,
  countFoundResults,
} from "@/components/chat/research-theme-board";

const PLAN_THEMES: ThemeAgentCard[] = [
  {
    id: "ghosting",
    title: "Ghosting and sudden endings",
    status: "ready",
    sources: [
      { id: "apify-reddit", sourceId: "apify-reddit", label: "Reddit", maxItems: 40, status: "ready" },
      { id: "apify-twitter", sourceId: "apify-twitter", label: "X", maxItems: 80, status: "ready" },
    ],
  },
  {
    id: "workarounds",
    title: "Workarounds people already cobble together",
    status: "ready",
    sources: [
      { id: "apify-youtube", sourceId: "apify-youtube", label: "YouTube", maxItems: 20, status: "ready" },
      { id: "tavily", sourceId: "tavily", label: "Web", maxItems: 15, status: "ready" },
    ],
  },
  {
    id: "pay",
    title: "Willingness to pay for support",
    status: "ready",
    sources: [
      { id: "apify-tiktok", sourceId: "apify-tiktok", label: "TikTok", maxItems: 60, status: "ready" },
      { id: "apify-producthunt", sourceId: "apify-producthunt", label: "Product Hunt", maxItems: 15, status: "ready" },
    ],
  },
];

function resetSourceState(themes: ThemeAgentCard[]): ThemeAgentCard[] {
  return themes.map((theme) => ({
    ...theme,
    status: "ready",
    sources: theme.sources.map((source) => ({
      ...source,
      status: "ready" as const,
      found: undefined,
    })),
  }));
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}m ${rest}s` : `${rest}s`;
}

export default function ResearchAgentsPlaygroundPage() {
  const [planThemes, setPlanThemes] = useState(PLAN_THEMES);
  const [livePhase, setLivePhase] = useState<ResearchBoardPhase>("plan");
  const [refused, setRefused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const themesRef = useRef(planThemes);
  themesRef.current = planThemes;

  useEffect(() => {
    if (livePhase !== "running") return;
    const progress = buildResearchProgress(themesRef.current);
    let index = 0;
    const timer = window.setInterval(() => {
      const event = progress[index];
      index += 1;
      if (!event) {
        window.clearInterval(timer);
        setLivePhase("completed");
        return;
      }
      setPlanThemes((current) => applySourceProgress(current, event));
    }, 420);
    return () => window.clearInterval(timer);
  }, [livePhase]);

  useEffect(() => {
    if (livePhase === "plan") {
      setElapsedSec(0);
      return;
    }
    if (livePhase !== "running") return;
    const timer = window.setInterval(() => {
      setElapsedSec((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [livePhase]);

  const updateMax = (themeId: string, sourceId: string, maxItems: number) => {
    setPlanThemes((current) =>
      current.map((theme) =>
        theme.id !== themeId
          ? theme
          : {
              ...theme,
              sources: theme.sources.map((source) =>
                source.id === sourceId ? { ...source, maxItems } : source,
              ),
            },
      ),
    );
  };

  const resetPlan = () => {
    setLivePhase("plan");
    setElapsedSec(0);
    setRefused(false);
    setPlanThemes((current) => resetSourceState(current));
  };

  const found = countFoundResults(planThemes);
  const sourceTotal = planThemes.reduce((sum, theme) => sum + theme.sources.length, 0);
  const sourceDone = planThemes.reduce(
    (sum, theme) =>
      sum + theme.sources.filter((source) => source.status === "completed").length,
    0,
  );

  return (
    <div className="workspace-shell min-h-screen">
      <div className="mx-auto w-full max-w-[480px] space-y-8 py-6">
        <header>
          <p className="dashboard-subtitle">Playground</p>
          <h1 className="dashboard-title">Themed research cards</h1>
          <p className="dashboard-subtitle mt-2">
            Visual only. Launch and Refuse here do not start a real run.
          </p>
        </header>

        <section className="space-y-3">
          <p className="workspace-message-paragraph">
            Here are the sub-agents I would launch. You can change how many
            results each source collects, refuse, or reply in chat to modify
            them.
          </p>
          {refused ? (
            <div className="workspace-inset-row p-4">
              <p className="workspace-card-copy">Plan refused. Nothing will run.</p>
              <button
                type="button"
                className="workspace-btn-ghost mt-3"
                onClick={resetPlan}
              >
                Restore plan
              </button>
            </div>
          ) : (
            <ResearchThemeBoard
              phase={livePhase}
              themes={planThemes}
              stats={
                livePhase === "plan"
                  ? undefined
                  : {
                      results: found,
                      sources: `${sourceDone}/${sourceTotal} sources`,
                      duration: formatDuration(elapsedSec),
                    }
              }
              onMaxItemsChange={updateMax}
              onLaunch={() => {
                setPlanThemes((current) => resetSourceState(current));
                setElapsedSec(0);
                setLivePhase("running");
              }}
              onRefuse={() => {
                setRefused(true);
                setLivePhase("plan");
              }}
              onReset={resetPlan}
            />
          )}
        </section>
      </div>
    </div>
  );
}
