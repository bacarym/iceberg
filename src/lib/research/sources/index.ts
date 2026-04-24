import type { SourceId } from "@/types";
import type { SourceModule } from "./types";

const registry: Partial<Record<SourceId, SourceModule>> = {};

export function registerSource(source: SourceModule): void {
  registry[source.id] = source;
}

export function getSource(id: SourceId): SourceModule {
  const src = registry[id];
  if (!src) {
    throw new Error(`Source not registered: ${id}`);
  }
  return src;
}

export function listSources(): SourceModule[] {
  return Object.values(registry).filter(
    (s): s is SourceModule => s !== undefined,
  );
}

export function resetRegistry(): void {
  for (const key of Object.keys(registry) as SourceId[]) {
    delete registry[key];
  }
}
