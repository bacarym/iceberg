"use client";

import { useState } from "react";
import { SourceIcon } from "@/components/ui/source-icon";
import { isActiveSourceId } from "@/lib/research/source-availability";
import type { DiscoveryState, SourceId } from "@/types";

const SOURCES: Array<{ id: SourceId; name: string; en: string; fr: string }> = [
  { id: "apify-reddit", name: "Reddit", en: "Frustrations and lived experiences", fr: "Frustrations et expériences vécues" },
  { id: "apify-twitter", name: "X", en: "Recent complaints and discussions", fr: "Plaintes et discussions récentes" },
  { id: "apify-youtube", name: "YouTube", en: "Reviews and comments", fr: "Avis et commentaires" },
  { id: "apify-tiktok", name: "TikTok", en: "Emerging signals · deep research", fr: "Signaux émergents · recherche approfondie" },
  { id: "app-store", name: "App Store", en: "Competing apps and user reviews", fr: "Apps concurrentes et avis utilisateurs" },
  { id: "apify-meta-ads", name: "Meta Ads", en: "Advertisers, offers and advertising messages", fr: "Annonceurs, offres et arguments publicitaires" },
  { id: "tavily", name: "Web", en: "Broader evidence and alternatives", fr: "Sources complémentaires et alternatives" },
];

export function ResearchSourcePicker({ discovery, french = false, disabled = false, onConfirm }: {
  discovery: DiscoveryState;
  french?: boolean;
  disabled?: boolean;
  onConfirm: (sources: SourceId[], allowWebFallback: boolean) => void;
}) {
  const [selected, setSelected] = useState<SourceId[]>(
    (discovery.selectedSources.length ? discovery.selectedSources : discovery.recommendedSources).filter(isActiveSourceId),
  );
  const [fallback, setFallback] = useState(discovery.allowWebFallback);
  const title = french ? "Où veux-tu chercher ?" : "Where should we search?";

  return (
    <form className="workspace-inset-row space-y-4 p-4 sm:p-5" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled && selected.length) onConfirm(selected, fallback);
    }}>
      <fieldset disabled={disabled} aria-label={title} className="min-w-0 space-y-3">
        <legend className="workspace-artifact-title mb-2">{title}</legend>
        <p className="workspace-card-copy text-fg-muted">{discovery.brief}</p>
        <p className="text-xs leading-5 text-fg-muted">
          {french ? "Choisis les sources du plan. Tu pourras le revoir avant de lancer la recherche." : "Choose the plan’s sources. You can review it before starting research."}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {SOURCES.map((source) => (
            <label key={source.id} className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${selected.includes(source.id) ? "border-fg/35 bg-bg" : "border-line/60 hover:border-line-hover"}`}>
              <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[var(--workspace-ink)]" checked={selected.includes(source.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, source.id] : current.filter((id) => id !== source.id))} />
              <SourceIcon sourceId={source.id} className="mt-0.5 h-5 w-5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{source.name}</span>
                <span className="mt-0.5 block text-xs leading-5 text-fg-muted">{french ? source.fr : source.en}</span>
                {discovery.recommendedSources.includes(source.id) && <span className="block text-xs text-fg-secondary">{french ? "Recommandé" : "Recommended"}</span>}
              </span>
            </label>
          ))}
        </div>
        <label className="flex items-start gap-2 text-xs leading-5 text-fg-muted">
          <input type="checkbox" className="mt-1 shrink-0" checked={fallback} onChange={(event) => setFallback(event.target.checked)} />
          <span>{french ? "Autoriser une recherche web sur les mêmes plateformes si leur collecte échoue." : "Allow web search on the same platforms if their collection fails."}</span>
        </label>
      </fieldset>
      <button type="submit" disabled={disabled || selected.length === 0} className="workspace-artifact-button disabled:cursor-not-allowed disabled:opacity-40">
        {french ? "Préparer le plan de recherche" : "Prepare research plan"}
      </button>
    </form>
  );
}
