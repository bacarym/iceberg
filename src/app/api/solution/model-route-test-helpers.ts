import { expect } from "vitest";

export function makeGeminiResponse(
  value: unknown,
  finishReason = "STOP",
): Response {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return Response.json({
    candidates: [
      {
        content: { parts: [{ text }] },
        finishReason,
      },
    ],
  });
}

export function makeOpenAiResponse(
  value: unknown,
  status: "completed" | "incomplete" = "completed",
): Response {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return Response.json({
    status,
    output_text: text,
    output:
      status === "completed"
        ? [
            {
              type: "message",
              content: [{ type: "output_text", text }],
            },
          ]
        : [],
    incomplete_details:
      status === "incomplete" ? { reason: "max_output_tokens" } : null,
  });
}

export function getRequestBody(
  fetchMock: ReturnType<typeof import("vitest").vi.fn>,
  callIndex = 0,
): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[callIndex] as [string, RequestInit];
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function expectRecursivelyStrictSchema(
  schema: unknown,
  path = "$",
): void {
  expect(isRecord(schema), `${path} must be a schema object`).toBe(true);
  if (!isRecord(schema)) return;

  const declaredTypes = Array.isArray(schema.type)
    ? schema.type
    : [schema.type];
  if (declaredTypes.includes("object")) {
    expect(
      isRecord(schema.properties),
      `${path}.properties must be an object`,
    ).toBe(true);
    if (isRecord(schema.properties)) {
      const propertyKeys = Object.keys(schema.properties).sort();
      const required = Array.isArray(schema.required)
        ? [...schema.required].sort()
        : [];
      expect(required, `${path}.required must contain every property`).toEqual(
        propertyKeys,
      );
      expect(
        schema.additionalProperties,
        `${path}.additionalProperties must be false`,
      ).toBe(false);
      for (const [key, child] of Object.entries(schema.properties)) {
        expectRecursivelyStrictSchema(child, `${path}.properties.${key}`);
      }
    }
  }

  if (schema.items !== undefined) {
    expectRecursivelyStrictSchema(schema.items, `${path}.items`);
  }
  for (const keyword of ["allOf", "anyOf", "oneOf"]) {
    const children = schema[keyword];
    if (!Array.isArray(children)) continue;
    children.forEach((child, index) =>
      expectRecursivelyStrictSchema(child, `${path}.${keyword}[${index}]`),
    );
  }
}

export function getOpenAiSchema(
  fetchMock: ReturnType<typeof import("vitest").vi.fn>,
  callIndex = 0,
): unknown {
  const body = getRequestBody(fetchMock, callIndex);
  const text = body.text;
  if (!isRecord(text)) return undefined;
  const format = text.format;
  return isRecord(format) ? format.schema : undefined;
}
