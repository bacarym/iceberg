import type { PlannedAgent, SourceId } from "@/types";

export const ACTIVE_SOURCE_IDS: readonly SourceId[] = [
  "apify-reddit", "apify-twitter", "apify-youtube", "apify-tiktok",
  "app-store", "apify-meta-ads", "tavily",
];
export const RETIRED_SOURCE_IDS: readonly SourceId[] = ["hn-algolia", "apify-producthunt"];

export function isActiveSourceId(value: unknown): value is SourceId {
  return typeof value === "string" && ACTIVE_SOURCE_IDS.includes(value as SourceId);
}

export function isMarketSource(sourceId: string): boolean {
  return sourceId === "app-store" || sourceId === "apify-meta-ads";
}

const countries = new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));

export function isMarketCountry(value: unknown): value is string {
  return typeof value === "string" && countries.has(value);
}

export function limitSourceItems(sourceId: string, value: number): number {
  return Math.min(isMarketSource(sourceId) ? 50 : 1000, Math.max(1, Number.isFinite(value) ? Math.round(value) : 1));
}

export function getAgentAvailabilityError(agent: Pick<PlannedAgent, "sourceId" | "sourceParamsOverride">): string | null {
  if (!isActiveSourceId(agent.sourceId)) {
    return `Research source ${agent.sourceId} is no longer available. Choose available sources and prepare a new plan.`;
  }
  if (isMarketSource(agent.sourceId)) {
    if (!isMarketCountry(agent.sourceParamsOverride?.country)) return "App Store and Meta Ads require an explicit ISO country in the research plan.";
    const limit = agent.sourceParamsOverride?.maxItems;
    if (limit !== undefined && (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 50)) return "App Store and Meta Ads support 1 to 50 results per agent.";
  }
  return null;
}
