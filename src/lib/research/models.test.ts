import { describe, expect, it } from "vitest";
import * as appModels from "@/lib/llm/models";
import {
  APP_MODELS,
  DEFAULT_APP_MODEL_ID,
  MAX_MODEL_OUTPUT_TOKENS,
  getAppModel,
  getProviderModelId,
  isAppModelId,
  resolveAppModelId,
} from "@/lib/llm/models";
import {
  DEFAULT_RESEARCH_MODEL_ID,
  RESEARCH_MODELS,
  getResearchModel,
  isResearchModelId,
  resolveResearchModelId,
} from "./models";

describe("research model catalog", () => {
  it("exposes the global catalog through the research compatibility aliases", () => {
    expect(RESEARCH_MODELS).toBe(APP_MODELS);
    expect(RESEARCH_MODELS.map((model) => model.id)).toEqual([
      "gemini-3.5-flash",
      "gemini-3.6-flash",
      "gemini-3.7-flash",
      "gpt-5.6-sol",
      "gpt-5.6-terra",
      "gpt-5.6-luna",
      "gpt-5.6-luna-ultra",
    ]);
    expect(RESEARCH_MODELS.map((model) => model.provider)).toEqual([
      "gemini",
      "gemini",
      "gemini",
      "openai",
      "openai",
      "openai",
      "openai",
    ]);
    expect(MAX_MODEL_OUTPUT_TOKENS).toBe(20_000);
  });

  it("defaults legacy app and research data to GPT-5.6 Luna Max", () => {
    expect(DEFAULT_APP_MODEL_ID).toBe("gpt-5.6-luna");
    expect(DEFAULT_RESEARCH_MODEL_ID).toBe(DEFAULT_APP_MODEL_ID);
    expect(resolveAppModelId()).toBe("gpt-5.6-luna");
    expect(resolveResearchModelId()).toBe("gpt-5.6-luna");
  });

  it("strictly resolves only missing legacy or valid model ids", () => {
    const strictResolver = (
      appModels as typeof appModels & {
        resolveAppModelIdStrict?: (value?: unknown) => string;
      }
    ).resolveAppModelIdStrict;
    expect(strictResolver).toBeTypeOf("function");
    if (!strictResolver) return;
    expect(strictResolver()).toBe("gpt-5.6-luna");
    expect(strictResolver("gemini-3.5-flash")).toBe(
      "gemini-3.5-flash",
    );
  });

  it.each([null, "unsupported", 42, {}, []])(
    "rejects explicit invalid model value %j at strict boundaries",
    (modelId) => {
      const strictResolver = (
        appModels as typeof appModels & {
          resolveAppModelIdStrict?: (value?: unknown) => string;
        }
      ).resolveAppModelIdStrict;
      expect(strictResolver).toBeTypeOf("function");
      if (!strictResolver) return;
      expect(() => strictResolver(modelId)).toThrow(
        "Unsupported app model",
      );
    },
  );

  it("validates untrusted identifiers before catalog lookup", () => {
    expect(isAppModelId("gpt-5.6-luna")).toBe(true);
    expect(isAppModelId("gpt-5.6-terra")).toBe(true);
    expect(isAppModelId("gpt-5.6-sol")).toBe(true);
    expect(isAppModelId("gpt-5.6-luna-ultra")).toBe(true);
    expect(isAppModelId("gemini-3.7-flash")).toBe(true);
    expect(isAppModelId("gemini-2.0-flash")).toBe(false);
    expect(resolveAppModelId("unsupported")).toBe("gpt-5.6-luna");
    expect(isResearchModelId("gpt-5.6-luna")).toBe(true);
    expect(isResearchModelId("gemini-2.0-flash")).toBe(false);
    expect(isResearchModelId(undefined)).toBe(false);
    expect(getResearchModel("gpt-5.6-luna")).toBe(
      getAppModel("gpt-5.6-luna"),
    );
  });

  it("marks GPT-5.6 Luna Max as the recommended higher-latency model", () => {
    expect(APP_MODELS.map((model) => model.label)).toEqual([
      "Gemini 3.5 Flash",
      "Gemini 3.6 Flash",
      "Gemini 3.7 Flash",
      "OpenAI",
      "GPT-5.6 Terra Max",
      "GPT-5.6 Luna Max",
      "GPT-5.6 Luna Ultra",
    ]);
    expect(getAppModel("gpt-5.6-luna")).toMatchObject({
      provider: "openai",
      recommended: true,
      warning: "Higher latency",
    });
    expect(getProviderModelId(getAppModel("gpt-5.6-luna-ultra"))).toBe(
      "gpt-5.6-luna",
    );
    expect(getProviderModelId(getAppModel("gpt-5.6-terra"))).toBe(
      "gpt-5.6-terra",
    );
    expect(getProviderModelId(getAppModel("gpt-5.6-sol"))).toBe("gpt-5.6-sol");
    expect(getProviderModelId(getAppModel("gemini-3.7-flash"))).toBe(
      "gemini-3.7-flash",
    );
  });
});
