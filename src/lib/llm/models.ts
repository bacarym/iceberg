export type AppModelId =
  | "gemini-3.5-flash"
  | "gemini-3.6-flash"
  | "gemini-3.7-flash"
  | "gpt-5.6-sol"
  | "gpt-5.6-terra"
  | "gpt-5.6-luna"
  | "gpt-5.6-luna-ultra";

export type AppLlmProvider = "gemini" | "openai";

export interface AppModelDefinition {
  id: AppModelId;
  label: string;
  provider: AppLlmProvider;
  description: string;
  recommended?: boolean;
  warning?: string;
  apiModelId?: string;
}

export const MAX_MODEL_OUTPUT_TOKENS = 20_000;

export const DEFAULT_APP_MODEL_ID: AppModelId = "gpt-5.6-luna";

export const APP_MODELS: readonly AppModelDefinition[] = [
  {
    id: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    provider: "gemini",
    description: "Fast and stable for everyday work.",
  },
  {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    provider: "gemini",
    description: "Balanced speed and quality.",
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    provider: "gemini",
    description: "Newest fast Gemini model.",
  },
  {
    id: "gpt-5.6-sol",
    label: "OpenAI",
    provider: "openai",
    description: "GPT-5.6 Sol, the strongest OpenAI model.",
    warning: "Higher latency",
  },
  {
    id: "gpt-5.6-terra",
    label: "GPT-5.6 Terra Max",
    provider: "openai",
    description: "Balanced OpenAI model for everyday work.",
  },
  {
    id: "gpt-5.6-luna",
    label: "GPT-5.6 Luna Max",
    provider: "openai",
    description: "Maximum reasoning for complex work.",
    recommended: true,
    warning: "Higher latency",
  },
  {
    id: "gpt-5.6-luna-ultra",
    label: "GPT-5.6 Luna Ultra",
    provider: "openai",
    apiModelId: "gpt-5.6-luna",
    description: "Fast OpenAI model for quick follow-up.",
  },
] as const;

const APP_MODEL_IDS = new Set<AppModelId>(
  APP_MODELS.map((model) => model.id),
);

export function isAppModelId(value: unknown): value is AppModelId {
  return typeof value === "string" && APP_MODEL_IDS.has(value as AppModelId);
}

export function resolveAppModelId(value?: unknown): AppModelId {
  return isAppModelId(value) ? value : DEFAULT_APP_MODEL_ID;
}

export function resolveAppModelIdStrict(value?: unknown): AppModelId {
  if (value === undefined) return DEFAULT_APP_MODEL_ID;
  if (isAppModelId(value)) return value;
  throw new Error("Unsupported app model.");
}

export function getAppModel(modelId: AppModelId): AppModelDefinition {
  return APP_MODELS.find((model) => model.id === modelId)!;
}

export function getProviderModelId(model: AppModelDefinition): string {
  return model.apiModelId ?? model.id;
}
