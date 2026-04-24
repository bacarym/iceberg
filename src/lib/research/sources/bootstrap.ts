import { registerSource, resetRegistry } from "./index";
import { createApifyRedditSource } from "./apify-reddit";
import { createTavilySource } from "./tavily";

let bootstrapped = false;

export function bootstrapSources(): void {
  if (bootstrapped) return;
  registerSource(createApifyRedditSource());
  registerSource(createTavilySource());
  bootstrapped = true;
}

export function rebootstrapForTests(): void {
  resetRegistry();
  bootstrapped = false;
  bootstrapSources();
}
