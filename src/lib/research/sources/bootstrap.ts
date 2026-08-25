import { registerSource, resetRegistry } from "./index";
import { createApifyRedditSource } from "./apify-reddit";
import { createApifyTwitterSource } from "./apify-twitter";
import { createApifyYouTubeSource } from "./apify-youtube";
import { createApifyProductHuntSource } from "./apify-producthunt";
import { createApifyTikTokSource } from "./apify-tiktok";
import { createHNAlgoliaSource } from "./hn-algolia";
import { createTavilySource } from "./tavily";

let bootstrapped = false;

export function bootstrapSources(): void {
  if (bootstrapped) return;
  registerSource(createApifyRedditSource());
  registerSource(createApifyTwitterSource());
  registerSource(createApifyYouTubeSource());
  registerSource(createApifyProductHuntSource());
  registerSource(createApifyTikTokSource());
  registerSource(createHNAlgoliaSource());
  registerSource(createTavilySource());
  bootstrapped = true;
}

export function rebootstrapForTests(): void {
  resetRegistry();
  bootstrapped = false;
  bootstrapSources();
}
