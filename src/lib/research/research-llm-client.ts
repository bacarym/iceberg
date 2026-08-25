import type { ModelImage } from "@/lib/chat-images";
import {
  ModelClientError,
  callModelJson,
} from "@/lib/llm/client";
import type { AppModelId } from "@/lib/llm/models";

type ResearchModelErrorCode =
  | "configuration"
  | "provider"
  | "invalid_output"
  | "incomplete"
  | "refusal";

export class ResearchModelError extends Error {
  constructor(
    message: string,
    public readonly code: ResearchModelErrorCode,
  ) {
    super(message);
    this.name = "ResearchModelError";
  }
}

interface CallResearchModelBaseOptions {
  modelId: AppModelId;
  prompt: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  temperature?: number;
  images?: ModelImage[];
}

export interface CallResearchModelOptions
  extends CallResearchModelBaseOptions {
  decode?: never;
  validate?: (value: unknown) => boolean;
}

export interface CallResearchModelTypedOptions<T>
  extends CallResearchModelBaseOptions {
  decode: (value: unknown) => value is T;
  validate?: (value: T) => boolean;
}

export function callResearchModel(
  options: CallResearchModelOptions,
): Promise<unknown>;
export function callResearchModel<T>(
  options: CallResearchModelTypedOptions<T>,
): Promise<T>;
export async function callResearchModel<T>(
  options:
    | CallResearchModelOptions
    | CallResearchModelTypedOptions<T>,
): Promise<unknown | T> {
  try {
    if (typeof options.decode === "function") {
      return await callModelJson({
        modelId: options.modelId,
        prompt: options.prompt,
        schemaName: options.schemaName,
        schema: options.schema,
        temperature: options.temperature,
        images: options.images,
        decode: options.decode,
        validate: options.validate,
      });
    }
    return await callModelJson({
      modelId: options.modelId,
      prompt: options.prompt,
      schemaName: options.schemaName,
      schema: options.schema,
      temperature: options.temperature,
      images: options.images,
      validate: options.validate,
    });
  } catch (error) {
    if (!(error instanceof ModelClientError)) throw error;
    const message =
      error.code === "refusal"
        ? "The selected model refused the research request."
        : error.message;
    throw new ResearchModelError(message, error.code);
  }
}
