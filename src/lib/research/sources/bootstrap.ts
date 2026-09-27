import { registerSource, resetRegistry } from "./index";
import { createApifyRedditSource } from "./apify-reddit";
import { createApifyTwitterSource } from "./apify-twitter";
import { createApifyYouTubeSource } from "./apify-youtube";
import { createAppStoreSource } from "./app-store";
import { createApifyMetaAdsSource } from "./apify-meta-ads";
import { createApifyTikTokSource } from "./apify-tiktok";
import { createTavilySource } from "./tavily";

let bootstrapped = false;

export function bootstrapSources(): void {
  if (bootstrapped) return;
  registerSource(createApifyRedditSource());
  registerSource(createApifyTwitterSource());
  registerSource(createApifyYouTubeSource());
  registerSource(createAppStoreSource());
  registerSource(createApifyMetaAdsSource());
  registerSource(createApifyTikTokSource());
  registerSource(createTavilySource());
  bootstrapped = true;
}

export function rebootstrapForTests(): void {
  resetRegistry();
  bootstrapped = false;
  bootstrapSources();
}
