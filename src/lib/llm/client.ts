import type { ModelImage } from "@/lib/chat-images";
import {
  MAX_MODEL_OUTPUT_TOKENS,
  getAppModel,
  getProviderModelId,
  isAppModelId,
  type AppModelDefinition,
  type AppModelId,
} from "./models";

export type { ModelImage };

export interface ModelMessage {
  role: "user" | "assistant";
  content: string;
  images?: ModelImage[];
}

export interface CallModelTextOptions {
  modelId: AppModelId;
  system?: string;
  prompt?: string;
  messages?: ModelMessage[];
  temperature?: number;
  allowIncomplete?: boolean;
}

interface CallModelJsonBaseOptions {
  modelId: AppModelId;
  prompt: string;
  temperature?: number;
  schemaName: string;
  schema: Record<string, unknown>;
  images?: ModelImage[];
}

export interface CallModelJsonOptions extends CallModelJsonBaseOptions {
  decode?: never;
  validate?: (value: unknown) => boolean;
}

export interface CallModelJsonTypedOptions<T>
  extends CallModelJsonBaseOptions {
  decode: (value: unknown) => value is T;
  validate?: (value: T) => boolean;
}

export interface CallModelConversationJsonOptions<T>
  extends Omit<CallModelJsonTypedOptions<T>, "prompt" | "images"> {
  system?: string;
  messages: ModelMessage[];
}

type ModelClientErrorCode =
  | "configuration"
  | "provider"
  | "invalid_output"
  | "incomplete"
  | "refusal";

export class ModelClientError extends Error {
  constructor(
    message: string,
    public readonly code: ModelClientErrorCode,
  ) {
    super(message);
    this.name = "ModelClientError";
  }
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
}

interface OpenAiResponse {
  status?: string;
  output_text?: string;
  incomplete_details?: {
    reason?: string;
  } | null;
  output?: Array<{
    type?: string;
    refusal?: string;
    content?: Array<{
      type?: string;
      text?: string;
      refusal?: string;
    }>;
  }>;
}

const DEFAULT_TEMPERATURE = 0.4;
const GEMINI_REFUSAL_REASONS = new Set([
  "SAFETY",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "IMAGE_SAFETY",
]);
const OPENAI_REFUSAL_INCOMPLETE_REASONS = new Set([
  "content_filter",
  "content_policy_violation",
  "refusal",
  "safety",
  "blocked",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function malformedProviderResponse(provider: "Gemini" | "OpenAI"): never {
  throw new ModelClientError(
    `${provider} returned a malformed response.`,
    "provider",
  );
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  provider: "Gemini" | "OpenAI",
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") malformedProviderResponse(provider);
  return value;
}

function parseGeminiResponse(value: unknown): GeminiResponse {
  if (!isRecord(value)) malformedProviderResponse("Gemini");

  let promptFeedback: GeminiResponse["promptFeedback"];
  if (value.promptFeedback !== undefined) {
    if (!isRecord(value.promptFeedback)) {
      malformedProviderResponse("Gemini");
    }
    const blockReason = readOptionalString(
      value.promptFeedback,
      "blockReason",
      "Gemini",
    );
    promptFeedback = blockReason === undefined ? {} : { blockReason };
  }

  let candidates: GeminiResponse["candidates"];
  if (value.candidates !== undefined) {
    if (!Array.isArray(value.candidates)) {
      malformedProviderResponse("Gemini");
    }
    candidates = value.candidates.map((candidateValue) => {
      if (!isRecord(candidateValue)) {
        malformedProviderResponse("Gemini");
      }
      const finishReason = readOptionalString(
        candidateValue,
        "finishReason",
        "Gemini",
      );

      let content: NonNullable<
        NonNullable<GeminiResponse["candidates"]>[number]["content"]
      > | undefined;
      if (candidateValue.content !== undefined) {
        if (!isRecord(candidateValue.content)) {
          malformedProviderResponse("Gemini");
        }
        let parts: NonNullable<
          NonNullable<
            NonNullable<GeminiResponse["candidates"]>[number]["content"]
          >["parts"]
        > | undefined;
        if (candidateValue.content.parts !== undefined) {
          if (!Array.isArray(candidateValue.content.parts)) {
            malformedProviderResponse("Gemini");
          }
          parts = candidateValue.content.parts.map((partValue) => {
            if (!isRecord(partValue)) {
              malformedProviderResponse("Gemini");
            }
            const text = readOptionalString(partValue, "text", "Gemini");
            return text === undefined ? {} : { text };
          });
        }
        content = parts === undefined ? {} : { parts };
      }

      return {
        ...(content === undefined ? {} : { content }),
        ...(finishReason === undefined ? {} : { finishReason }),
      };
    });
  }

  return {
    ...(candidates === undefined ? {} : { candidates }),
    ...(promptFeedback === undefined ? {} : { promptFeedback }),
  };
}

function parseOpenAiResponse(value: unknown): OpenAiResponse {
  if (!isRecord(value)) malformedProviderResponse("OpenAI");

  const status = readOptionalString(value, "status", "OpenAI");
  if (status === undefined) malformedProviderResponse("OpenAI");
  const outputText = readOptionalString(value, "output_text", "OpenAI");

  let incompleteDetails: OpenAiResponse["incomplete_details"];
  if (value.incomplete_details === null) {
    incompleteDetails = null;
  } else if (value.incomplete_details !== undefined) {
    if (!isRecord(value.incomplete_details)) {
      malformedProviderResponse("OpenAI");
    }
    const reason = readOptionalString(
      value.incomplete_details,
      "reason",
      "OpenAI",
    );
    incompleteDetails = reason === undefined ? {} : { reason };
  }

  let output: OpenAiResponse["output"];
  if (value.output !== undefined) {
    if (!Array.isArray(value.output)) malformedProviderResponse("OpenAI");
    output = value.output.map((itemValue) => {
      if (!isRecord(itemValue)) malformedProviderResponse("OpenAI");
      const type = readOptionalString(itemValue, "type", "OpenAI");
      const refusal = readOptionalString(itemValue, "refusal", "OpenAI");

      let content: NonNullable<OpenAiResponse["output"]>[number]["content"];
      if (itemValue.content !== undefined) {
        if (!Array.isArray(itemValue.content)) {
          malformedProviderResponse("OpenAI");
        }
        content = itemValue.content.map((contentValue) => {
          if (!isRecord(contentValue)) {
            malformedProviderResponse("OpenAI");
          }
          const contentType = readOptionalString(
            contentValue,
            "type",
            "OpenAI",
          );
          const text = readOptionalString(contentValue, "text", "OpenAI");
          const contentRefusal = readOptionalString(
            contentValue,
            "refusal",
            "OpenAI",
          );
          return {
            ...(contentType === undefined ? {} : { type: contentType }),
            ...(text === undefined ? {} : { text }),
            ...(contentRefusal === undefined
              ? {}
              : { refusal: contentRefusal }),
          };
        });
      }

      return {
        ...(type === undefined ? {} : { type }),
        ...(refusal === undefined ? {} : { refusal }),
        ...(content === undefined ? {} : { content }),
      };
    });
  }

  return {
    status,
    ...(outputText === undefined ? {} : { output_text: outputText }),
    ...(incompleteDetails === undefined
      ? {}
      : { incomplete_details: incompleteDetails }),
    ...(output === undefined ? {} : { output }),
  };
}

function getSelectedModel(modelId: unknown): AppModelDefinition {
  if (!isAppModelId(modelId)) {
    throw new ModelClientError(
      "The selected model is not supported.",
      "configuration",
    );
  }
  return getAppModel(modelId);
}

function getProviderEnvName(
  provider: AppModelDefinition["provider"],
): "GEMINI_API_KEY" | "OPENAI_API_KEY" {
  return provider === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
}

export function isModelConfigured(modelId: AppModelId): boolean {
  const model = getSelectedModel(modelId);
  return Boolean(process.env[getProviderEnvName(model.provider)]?.trim());
}

function requireProviderKey(
  provider: AppModelDefinition["provider"],
): string {
  const envName = getProviderEnvName(provider);
  const apiKey = process.env[envName]?.trim();
  if (!apiKey) {
    throw new ModelClientError(
      `${envName} is not configured.`,
      "configuration",
    );
  }
  return apiKey;
}

function requirePrompt(prompt: string | undefined): string {
  if (!prompt?.trim()) {
    throw new ModelClientError(
      "A non-empty prompt is required.",
      "configuration",
    );
  }
  return prompt;
}

function messageHasContent(message: ModelMessage): boolean {
  return Boolean(message.content?.trim() || message.images?.length);
}

function buildTextMessages(options: CallModelTextOptions): ModelMessage[] {
  const messages = [...(options.messages ?? [])];
  if (options.prompt?.trim()) {
    messages.push({ role: "user", content: options.prompt });
  }
  if (
    messages.length === 0 ||
    messages.some(
      (message) =>
        (message.role !== "user" && message.role !== "assistant") ||
        !messageHasContent(message),
    )
  ) {
    throw new ModelClientError(
      "At least one non-empty model message is required.",
      "configuration",
    );
  }
  return messages;
}

function toGeminiParts(message: ModelMessage): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [];
  for (const image of message.images ?? []) {
    parts.push({
      inline_data: {
        mime_type: image.mimeType,
        data: image.data,
      },
    });
  }
  if (message.content) {
    parts.push({ text: message.content });
  } else if (parts.length === 0) {
    parts.push({ text: "" });
  }
  return parts;
}

type OpenAiInputPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string };

type OpenAiInputMessage =
  | { role: string; content: string }
  | { role: string; content: OpenAiInputPart[] };

function toOpenAiMessage(message: ModelMessage): OpenAiInputMessage {
  if (!message.images?.length) {
    return { role: message.role, content: message.content };
  }
  const content: OpenAiInputPart[] = [];
  if (message.content.trim()) {
    content.push({ type: "input_text", text: message.content });
  }
  for (const image of message.images) {
    content.push({
      type: "input_image",
      image_url: `data:${image.mimeType};base64,${image.data}`,
    });
  }
  return { role: message.role, content };
}

function supportsDisabledThinking(modelId: string): boolean {
  return modelId.startsWith("gemini-2.5-");
}

function readGeminiText(data: GeminiResponse): string {
  const promptBlockReason = data.promptFeedback?.blockReason?.toUpperCase();
  if (
    promptBlockReason &&
    promptBlockReason !== "BLOCK_REASON_UNSPECIFIED"
  ) {
    throw new ModelClientError(
      "Gemini refused the request.",
      "refusal",
    );
  }

  const candidate = data.candidates?.[0];
  if (!candidate) {
    throw new ModelClientError(
      "Gemini returned no candidate.",
      "provider",
    );
  }

  const finishReason = candidate.finishReason?.toUpperCase();
  if (finishReason === "MAX_TOKENS") {
    throw new ModelClientError(
      "The selected model returned an incomplete response.",
      "incomplete",
    );
  }
  if (
    finishReason &&
    (GEMINI_REFUSAL_REASONS.has(finishReason) ||
      finishReason.includes("SAFETY"))
  ) {
    throw new ModelClientError(
      "Gemini refused the request.",
      "refusal",
    );
  }
  if (finishReason !== "STOP") {
    throw new ModelClientError(
      "Gemini did not complete the request.",
      "provider",
    );
  }

  const text = (candidate.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("");
  if (!text.trim()) {
    throw new ModelClientError(
      "The selected model returned no output.",
      "invalid_output",
    );
  }
  return text;
}

interface GeminiProviderRequest {
  system?: string;
  messages: ModelMessage[];
  temperature?: number;
  responseMimeType: "text/plain" | "application/json";
}

async function sendGeminiRequest(
  modelId: string,
  request: GeminiProviderRequest,
): Promise<string> {
  const apiKey = requireProviderKey("gemini");
  const generationConfig: Record<string, unknown> = {
    temperature: request.temperature ?? DEFAULT_TEMPERATURE,
    maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
    responseMimeType: request.responseMimeType,
  };
  if (supportsDisabledThinking(modelId)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const body = {
    ...(request.system?.trim()
      ? {
          systemInstruction: {
            parts: [{ text: request.system }],
          },
        }
      : {}),
    contents: request.messages.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: toGeminiParts(message),
    })),
    generationConfig,
  };

  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
      },
    );
  } catch {
    throw new ModelClientError(
      "Gemini could not be reached.",
      "provider",
    );
  }

  if (!response.ok) {
    throw new ModelClientError(
      `Gemini request failed with status ${response.status}.`,
      "provider",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ModelClientError(
      "Gemini returned an unreadable response.",
      "provider",
    );
  }
  return readGeminiText(parseGeminiResponse(data));
}

function callGeminiTextProvider(
  modelId: string,
  options: CallModelTextOptions,
): Promise<string> {
  return sendGeminiRequest(modelId, {
    system: options.system,
    messages: buildTextMessages(options),
    temperature: options.temperature,
    responseMimeType: "text/plain",
  });
}

function callGeminiJsonProvider(
  modelId: string,
  options: CallModelJsonBaseOptions,
): Promise<string> {
  return sendGeminiRequest(modelId, {
    messages: [
      {
        role: "user",
        content: requirePrompt(options.prompt),
        images: options.images,
      },
    ],
    temperature: options.temperature,
    responseMimeType: "application/json",
  });
}

function hasOpenAiRefusal(response: OpenAiResponse): boolean {
  return (response.output ?? []).some(
    (item) =>
      item.type === "refusal" ||
      typeof item.refusal === "string" ||
      (item.content ?? []).some(
        (content) =>
          content.type === "refusal" ||
          typeof content.refusal === "string",
      ),
  );
}

function extractOpenAiOutputText(response: OpenAiResponse): string {
  if (response.output_text?.trim()) {
    return response.output_text;
  }
  return (response.output ?? [])
    .flatMap((item) => item.content ?? [])
    .filter(
      (content) =>
        content.type === "output_text" && typeof content.text === "string",
    )
    .map((content) => content.text)
    .join("");
}

function readOpenAiText(
  response: OpenAiResponse,
  allowIncomplete = false,
): string {
  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason?.toLowerCase();
    if (
      reason &&
      (OPENAI_REFUSAL_INCOMPLETE_REASONS.has(reason) ||
        reason.includes("content_filter") ||
        reason.includes("refus") ||
        reason.includes("safety"))
    ) {
      throw new ModelClientError(
        "OpenAI refused the request.",
        "refusal",
      );
    }
    const partial = extractOpenAiOutputText(response);
    if (allowIncomplete && partial.trim()) {
      return partial;
    }
    throw new ModelClientError(
      "The selected model returned an incomplete response.",
      "incomplete",
    );
  }
  if (response.status !== "completed") {
    throw new ModelClientError(
      "OpenAI did not complete the request.",
      "provider",
    );
  }
  if (hasOpenAiRefusal(response)) {
    throw new ModelClientError(
      "OpenAI refused the request.",
      "refusal",
    );
  }
  const text = extractOpenAiOutputText(response);
  if (!text.trim()) {
    throw new ModelClientError(
      "The selected model returned no output.",
      "invalid_output",
    );
  }
  return text;
}

function buildOpenAiTextInput(
  options: CallModelTextOptions,
): string | OpenAiInputMessage[] {
  const messages = buildTextMessages(options);
  if (!options.system?.trim() && !options.messages?.length && options.prompt) {
    return options.prompt;
  }
  return [
    ...(options.system?.trim()
      ? [{ role: "system", content: options.system }]
      : []),
    ...messages.map(toOpenAiMessage),
  ];
}

function buildOpenAiJsonInput(
  options: CallModelJsonBaseOptions,
): string | OpenAiInputMessage[] {
  const prompt = requirePrompt(options.prompt);
  if (!options.images?.length) {
    return prompt;
  }
  return [
    toOpenAiMessage({
      role: "user",
      content: prompt,
      images: options.images,
    }),
  ];
}

interface OpenAiProviderRequest {
  input: string | OpenAiInputMessage[];
  jsonSchema?: {
    name: string;
    schema: Record<string, unknown>;
  };
}

async function sendOpenAiRequest(
  modelId: string,
  request: OpenAiProviderRequest,
  allowIncomplete = false,
): Promise<string> {
  const apiKey = requireProviderKey("openai");
  const body = {
    model: modelId,
    input: request.input,
    store: false,
    reasoning: { effort: "max" },
    max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
    ...(request.jsonSchema
      ? {
          text: {
            format: {
              type: "json_schema",
              name: request.jsonSchema.name,
              strict: true,
              schema: request.jsonSchema.schema,
            },
          },
        }
      : {}),
  };

  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ModelClientError(
      "OpenAI could not be reached.",
      "provider",
    );
  }

  if (!response.ok) {
    throw new ModelClientError(
      `OpenAI request failed with status ${response.status}.`,
      "provider",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ModelClientError(
      "OpenAI returned an unreadable response.",
      "provider",
    );
  }
  return readOpenAiText(parseOpenAiResponse(data), allowIncomplete);
}

function callOpenAiTextProvider(
  modelId: string,
  options: CallModelTextOptions,
): Promise<string> {
  return sendOpenAiRequest(
    modelId,
    {
      input: buildOpenAiTextInput(options),
    },
    options.allowIncomplete === true,
  );
}

function callOpenAiJsonProvider(
  modelId: string,
  options: CallModelJsonBaseOptions,
): Promise<string> {
  return sendOpenAiRequest(modelId, {
    input: buildOpenAiJsonInput(options),
    jsonSchema: {
      name: options.schemaName,
      schema: options.schema,
    },
  });
}

async function callSelectedTextProvider(
  model: AppModelDefinition,
  options: CallModelTextOptions,
): Promise<string> {
  const providerModelId = getProviderModelId(model);
  if (model.provider === "gemini") {
    return callGeminiTextProvider(providerModelId, options);
  }
  return callOpenAiTextProvider(providerModelId, options);
}

async function callSelectedJsonProvider(
  model: AppModelDefinition,
  options: CallModelJsonBaseOptions,
): Promise<string> {
  const providerModelId = getProviderModelId(model);
  if (model.provider === "gemini") {
    return callGeminiJsonProvider(providerModelId, options);
  }
  return callOpenAiJsonProvider(providerModelId, options);
}

function valuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => valuesEqual(value, right[index]))
    );
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        (key) => key in right && valuesEqual(left[key], right[key]),
      )
    );
  }
  return false;
}

/**
 * Local validation intentionally supports only this repository's schema subset.
 * Unknown keywords are rejected so provider-side validation is never mistaken
 * for local validation.
 */
const SUPPORTED_JSON_SCHEMA_KEYWORDS = new Set([
  "type",
  "enum",
  "const",
  "allOf",
  "anyOf",
  "oneOf",
  "not",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
]);
const SUPPORTED_JSON_SCHEMA_TYPES = new Set([
  "null",
  "boolean",
  "object",
  "array",
  "string",
  "number",
  "integer",
]);

function schemaConfigurationError(path: string, detail: string): never {
  throw new ModelClientError(
    `Unsupported JSON schema at ${path}: ${detail}.`,
    "configuration",
  );
}

function assertSupportedJsonSchema(
  schema: Record<string, unknown>,
  path = "$",
): void {
  for (const keyword of Object.keys(schema)) {
    if (!SUPPORTED_JSON_SCHEMA_KEYWORDS.has(keyword)) {
      schemaConfigurationError(path, `keyword "${keyword}"`);
    }
  }

  if (schema.type !== undefined) {
    const types =
      typeof schema.type === "string"
        ? [schema.type]
        : Array.isArray(schema.type)
          ? schema.type
          : schemaConfigurationError(path, '"type" must be a string or array');
    if (
      types.length === 0 ||
      types.some(
        (type) =>
          typeof type !== "string" ||
          !SUPPORTED_JSON_SCHEMA_TYPES.has(type),
      )
    ) {
      schemaConfigurationError(path, '"type" contains an unsupported value');
    }
  }

  if (schema.enum !== undefined && !Array.isArray(schema.enum)) {
    schemaConfigurationError(path, '"enum" must be an array');
  }
  if (
    schema.required !== undefined &&
    (!Array.isArray(schema.required) ||
      schema.required.some((key) => typeof key !== "string"))
  ) {
    schemaConfigurationError(path, '"required" must be a string array');
  }
  if (
    schema.additionalProperties !== undefined &&
    typeof schema.additionalProperties !== "boolean"
  ) {
    schemaConfigurationError(
      path,
      '"additionalProperties" supports booleans only',
    );
  }

  if (schema.properties !== undefined) {
    if (!isRecord(schema.properties)) {
      schemaConfigurationError(path, '"properties" must be an object');
    }
    for (const [property, propertySchema] of Object.entries(
      schema.properties,
    )) {
      if (!isRecord(propertySchema)) {
        schemaConfigurationError(
          `${path}.properties.${property}`,
          "schema must be an object",
        );
      }
      assertSupportedJsonSchema(
        propertySchema,
        `${path}.properties.${property}`,
      );
    }
  }

  if (schema.items !== undefined) {
    if (!isRecord(schema.items)) {
      schemaConfigurationError(path, '"items" must be a schema object');
    }
    assertSupportedJsonSchema(schema.items, `${path}.items`);
  }

  for (const keyword of ["allOf", "anyOf", "oneOf"] as const) {
    const nestedSchemas = schema[keyword];
    if (nestedSchemas === undefined) continue;
    if (
      !Array.isArray(nestedSchemas) ||
      nestedSchemas.length === 0 ||
      nestedSchemas.some((nestedSchema) => !isRecord(nestedSchema))
    ) {
      schemaConfigurationError(
        path,
        `"${keyword}" must be a non-empty schema array`,
      );
    }
    nestedSchemas.forEach((nestedSchema, index) => {
      if (!isRecord(nestedSchema)) return;
      assertSupportedJsonSchema(
        nestedSchema,
        `${path}.${keyword}[${index}]`,
      );
    });
  }

  if (schema.not !== undefined) {
    if (!isRecord(schema.not)) {
      schemaConfigurationError(path, '"not" must be a schema object');
    }
    assertSupportedJsonSchema(schema.not, `${path}.not`);
  }

  for (const keyword of [
    "minItems",
    "maxItems",
    "minLength",
    "maxLength",
  ] as const) {
    const constraint = schema[keyword];
    if (
      constraint !== undefined &&
      (typeof constraint !== "number" ||
        !Number.isInteger(constraint) ||
        constraint < 0)
    ) {
      schemaConfigurationError(
        path,
        `"${keyword}" must be a non-negative integer`,
      );
    }
  }

  for (const keyword of [
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
  ] as const) {
    const constraint = schema[keyword];
    if (
      constraint !== undefined &&
      (typeof constraint !== "number" || !Number.isFinite(constraint))
    ) {
      schemaConfigurationError(path, `"${keyword}" must be a finite number`);
    }
  }

  if (schema.pattern !== undefined) {
    if (typeof schema.pattern !== "string") {
      schemaConfigurationError(path, '"pattern" must be a string');
    }
    try {
      new RegExp(schema.pattern);
    } catch {
      schemaConfigurationError(path, '"pattern" must be a valid expression');
    }
  }
}

function matchesType(value: unknown, type: string): boolean {
  if (type === "null") return value === null;
  if (type === "array") return Array.isArray(value);
  if (type === "object") return isRecord(value);
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  return typeof value === type;
}

function matchesSchemaList(
  value: unknown,
  schemas: unknown[],
  mode: "all" | "any" | "one",
): boolean {
  const matches = schemas.filter(
    (schema) =>
      isRecord(schema) && matchesJsonSchema(value, schema),
  ).length;
  if (mode === "all") return matches === schemas.length;
  if (mode === "one") return matches === 1;
  return matches > 0;
}

function matchesJsonSchema(
  value: unknown,
  schema: Record<string, unknown>,
): boolean {
  if (
    Array.isArray(schema.enum) &&
    !schema.enum.some((allowed) => valuesEqual(value, allowed))
  ) {
    return false;
  }
  if ("const" in schema && !valuesEqual(value, schema.const)) {
    return false;
  }
  if (
    Array.isArray(schema.allOf) &&
    !matchesSchemaList(value, schema.allOf, "all")
  ) {
    return false;
  }
  if (
    Array.isArray(schema.anyOf) &&
    !matchesSchemaList(value, schema.anyOf, "any")
  ) {
    return false;
  }
  if (
    Array.isArray(schema.oneOf) &&
    !matchesSchemaList(value, schema.oneOf, "one")
  ) {
    return false;
  }
  if (isRecord(schema.not) && matchesJsonSchema(value, schema.not)) {
    return false;
  }

  const declaredTypes = Array.isArray(schema.type)
    ? schema.type.filter((type): type is string => typeof type === "string")
    : typeof schema.type === "string"
      ? [schema.type]
      : [];
  if (
    declaredTypes.length > 0 &&
    !declaredTypes.some((type) => matchesType(value, type))
  ) {
    return false;
  }

  if (isRecord(value)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    const required = Array.isArray(schema.required)
      ? schema.required.filter((key): key is string => typeof key === "string")
      : [];
    if (required.some((key) => !(key in value))) return false;
    if (
      schema.additionalProperties === false &&
      Object.keys(value).some((key) => !(key in properties))
    ) {
      return false;
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (
        key in value &&
        (!isRecord(propertySchema) ||
          !matchesJsonSchema(value[key], propertySchema))
      ) {
        return false;
      }
    }
  }

  if (Array.isArray(value)) {
    if (
      typeof schema.minItems === "number" &&
      value.length < schema.minItems
    ) {
      return false;
    }
    if (
      typeof schema.maxItems === "number" &&
      value.length > schema.maxItems
    ) {
      return false;
    }
    if (
      isRecord(schema.items) &&
      value.some(
        (item) =>
          !matchesJsonSchema(
            item,
            schema.items as Record<string, unknown>,
          ),
      )
    ) {
      return false;
    }
  }

  if (typeof value === "string") {
    if (
      typeof schema.minLength === "number" &&
      value.length < schema.minLength
    ) {
      return false;
    }
    if (
      typeof schema.maxLength === "number" &&
      value.length > schema.maxLength
    ) {
      return false;
    }
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(value)) return false;
      } catch {
        return false;
      }
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      return false;
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      return false;
    }
    if (
      typeof schema.exclusiveMinimum === "number" &&
      value <= schema.exclusiveMinimum
    ) {
      return false;
    }
    if (
      typeof schema.exclusiveMaximum === "number" &&
      value >= schema.exclusiveMaximum
    ) {
      return false;
    }
  }

  return true;
}

function parseJsonOutput(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)?.[1]?.trim();
  const candidates = fenced ? [trimmed, fenced] : [trimmed];
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Try the next defensive representation.
    }
  }
  throw new ModelClientError(
    "The selected model returned invalid structured output.",
    "invalid_output",
  );
}

function invalidJsonOutput(): never {
  throw new ModelClientError(
    "The selected model returned invalid structured output.",
    "invalid_output",
  );
}

function decodeSafely<T>(
  value: unknown,
  decode: (value: unknown) => value is T,
): value is T {
  try {
    return decode(value);
  } catch {
    return false;
  }
}

function validateSafely<T>(
  value: T,
  validate: ((value: T) => boolean) | undefined,
): boolean {
  if (!validate) return true;
  try {
    return validate(value);
  } catch {
    return false;
  }
}

function validateJsonOutput(
  raw: string,
  options: CallModelJsonOptions,
): unknown;
function validateJsonOutput<T>(
  raw: string,
  options: Omit<CallModelJsonTypedOptions<T>, "prompt">,
): T;
function validateJsonOutput<T>(
  raw: string,
  options: CallModelJsonOptions | Omit<CallModelJsonTypedOptions<T>, "prompt">,
): unknown | T {
  const parsed = parseJsonOutput(raw);
  if (!matchesJsonSchema(parsed, options.schema)) {
    invalidJsonOutput();
  }

  if (typeof options.decode === "function") {
    if (!decodeSafely(parsed, options.decode)) invalidJsonOutput();
    if (!validateSafely(parsed, options.validate)) invalidJsonOutput();
    return parsed;
  }

  if (!validateSafely(parsed, options.validate)) invalidJsonOutput();
  return parsed;
}

async function withSingleRetry<T>(
  operation: () => Promise<T>,
  retryInvalidOutput: boolean,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      const retryable =
        error instanceof ModelClientError &&
        (error.code === "incomplete" ||
          (retryInvalidOutput && error.code === "invalid_output"));
      if (!retryable || attempt === 1) throw error;
    }
  }
  throw new ModelClientError(
    "The selected model did not complete the request.",
    "provider",
  );
}

export async function callModelText(
  options: CallModelTextOptions,
): Promise<string> {
  const model = getSelectedModel(options.modelId);
  return withSingleRetry(
    () => callSelectedTextProvider(model, options),
    true,
  );
}

/** Structured responses that retain the roles and images of a conversation. */
export async function callModelConversationJson<T>(
  options: CallModelConversationJsonOptions<T>,
): Promise<T> {
  assertSupportedJsonSchema(options.schema);
  const model = getSelectedModel(options.modelId);
  const providerModelId = getProviderModelId(model);
  return withSingleRetry(async () => {
    const raw = model.provider === "gemini"
      ? await sendGeminiRequest(providerModelId, {
          system: options.system,
          messages: buildTextMessages(options),
          temperature: options.temperature,
          responseMimeType: "application/json",
        })
      : await sendOpenAiRequest(providerModelId, {
          input: buildOpenAiTextInput(options),
          jsonSchema: { name: options.schemaName, schema: options.schema },
        });
    return validateJsonOutput(raw, options);
  }, true);
}

export function callModelJson(
  options: CallModelJsonOptions,
): Promise<unknown>;
export function callModelJson<T>(
  options: CallModelJsonTypedOptions<T>,
): Promise<T>;
export async function callModelJson<T>(
  options: CallModelJsonOptions | CallModelJsonTypedOptions<T>,
): Promise<unknown | T> {
  assertSupportedJsonSchema(options.schema);
  const model = getSelectedModel(options.modelId);
  return withSingleRetry(async () => {
    const raw = await callSelectedJsonProvider(model, options);
    if (typeof options.decode === "function") {
      return validateJsonOutput(raw, options);
    }
    return validateJsonOutput(raw, options);
  }, true);
}
