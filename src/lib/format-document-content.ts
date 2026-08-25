import {
  parseChatContent,
  type ChatBlock,
} from "@/components/chat/format-chat-content";
import type { ProductSpec } from "@/types";

export type DocumentDisplayBlock =
  | { type: "heading"; text: string }
  | { type: "label"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "quote"; text: string }
  | { type: "list"; items: string[] };

const KEY_LABELS: Record<string, string> = {
  strategy: "Strategy",
  userExperience: "User experience",
  coreMechanics: "Core mechanics",
  resultsAndTrust: "Results and trust",
  measurement: "Measurement",
  businessModel: "Business model",
  successMetric: "Success metric",
  trustElements: "Trust elements",
  keyMetrics: "Key metrics",
  roiProof: "ROI proof",
};

export function humanizeDocumentKey(key: string): string {
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  const spaced = key
    .replace(/_/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

export function parseDocumentText(
  value: string,
  options: { skipHeading?: string } = {},
): DocumentDisplayBlock[] {
  const text = value.replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  const fromJson = parseJsonDocument(text);
  const blocks: DocumentDisplayBlock[] = fromJson
    ? fromJson
    : looksLikeMarkupDocument(text)
      ? chatBlocksToDocument(parseChatContent(softenDocumentMarkdown(text)))
      : [{ type: "paragraph", text: stripInlineMarkers(text) }];
  return skipMatchingHeading(blocks, options.skipHeading);
}

function looksLikeMarkupDocument(text: string): boolean {
  return /^(#{1,4}\s|```|[-*•]\s|\d+\.\s|>\s)/m.test(text);
}

export function visibleDocumentText(blocks: DocumentDisplayBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "list") return block.items.join(" ");
      return block.text;
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function documentPreviewText(
  value: string,
  options: { skipHeading?: string } = {},
): string {
  const blocks = parseDocumentText(value, options);
  const preview = blocks.find((block) => {
    if (block.type === "paragraph" || block.type === "quote") {
      return block.text.trim().length > 0;
    }
    return block.type === "list" && block.items.length > 0;
  });
  if (!preview) return visibleDocumentText(blocks);
  if (preview.type === "list") return preview.items.join(" ");
  return preview.text;
}

export function productSpecToDocumentText(spec: ProductSpec): string {
  return displayBlocksToProse(jsonToBlocks(spec));
}

function softenDocumentMarkdown(text: string): string {
  return text.replace(/^\s*\*\*([^*]+)\*\*\s*:/gm, "$1:");
}

function parseJsonDocument(text: string): DocumentDisplayBlock[] | null {
  const unfenced = unwrapJsonFence(text);
  if (!looksLikeJson(unfenced)) return null;
  try {
    const parsed: unknown = JSON.parse(unfenced);
    if (parsed && (typeof parsed === "object" || Array.isArray(parsed))) {
      const blocks = jsonToBlocks(parsed);
      return blocks.length > 0 ? blocks : null;
    }
    return null;
  } catch {
    return null;
  }
}

function unwrapJsonFence(text: string): string {
  const fenced = text.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);
  return fenced ? fenced[1].trim() : text;
}

function looksLikeJson(text: string): boolean {
  const trimmed = text.trim();
  return (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  );
}

function jsonToBlocks(value: unknown, depth = 0): DocumentDisplayBlock[] {
  if (value === null || value === undefined) return [];
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    const text = String(value).trim();
    return text ? [{ type: "paragraph", text }] : [];
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    if (value.every((item) => typeof item !== "object" || item === null)) {
      return [
        {
          type: "list",
          items: value.map((item) => String(item)).filter((item) => item.trim()),
        },
      ];
    }
    return value.flatMap((item) => jsonToBlocks(item, depth + 1));
  }
  if (typeof value === "object") {
    const blocks: DocumentDisplayBlock[] = [];
    for (const [key, child] of Object.entries(value)) {
      const title = humanizeDocumentKey(key);
      if (child && typeof child === "object" && !Array.isArray(child)) {
        blocks.push({ type: "heading", text: title });
        blocks.push(...jsonToBlocks(child, depth + 1));
        continue;
      }
      if (Array.isArray(child)) {
        blocks.push({ type: depth === 0 ? "heading" : "label", text: title });
        blocks.push(...jsonToBlocks(child, depth + 1));
        continue;
      }
      const text = child === null || child === undefined ? "" : String(child).trim();
      if (!text) continue;
      blocks.push({ type: "label", text: title });
      blocks.push({ type: "paragraph", text });
    }
    return blocks;
  }
  return [];
}

function chatBlocksToDocument(blocks: ChatBlock[]): DocumentDisplayBlock[] {
  const result: DocumentDisplayBlock[] = [];
  for (const block of blocks) {
    if (block.type === "heading") {
      result.push({ type: "heading", text: block.text });
      continue;
    }
    if (block.type === "label") {
      result.push({ type: "label", text: block.text });
      continue;
    }
    if (block.type === "list") {
      result.push({
        type: "list",
        items: block.items.map(stripInlineMarkers),
      });
      continue;
    }
    if (block.type === "code") {
      const fromJson = parseJsonDocument(block.text);
      if (fromJson) {
        result.push(...fromJson);
        continue;
      }
      const text = block.text.trim();
      if (text) result.push({ type: "paragraph", text });
      continue;
    }
    const quote = block.text.match(/^>\s?(.*)$/);
    if (quote) {
      const text = quote[1].trim();
      if (text) result.push({ type: "quote", text: stripInlineMarkers(text) });
      continue;
    }
    result.push({ type: "paragraph", text: stripInlineMarkers(block.text) });
  }
  return mergeCompactValueLabels(result);
}

function isCompactValueLabel(text: string): boolean {
  return text.length <= 4 && !/\s/.test(text);
}

function mergeCompactValueLabels(
  blocks: DocumentDisplayBlock[],
): DocumentDisplayBlock[] {
  const merged: DocumentDisplayBlock[] = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    const next = blocks[index + 1];
    if (
      block.type === "label" &&
      isCompactValueLabel(block.text) &&
      next?.type === "paragraph"
    ) {
      merged.push({
        type: "paragraph",
        text: `${block.text}: ${next.text}`,
      });
      index += 1;
      continue;
    }
    merged.push(block);
  }
  return merged;
}

function skipMatchingHeading(
  blocks: DocumentDisplayBlock[],
  skipHeading?: string,
): DocumentDisplayBlock[] {
  if (!skipHeading) return blocks;
  const [first, ...rest] = blocks;
  if (
    first?.type === "heading" &&
    first.text.trim().toLowerCase() === skipHeading.trim().toLowerCase()
  ) {
    return rest;
  }
  return blocks;
}

function displayBlocksToProse(blocks: DocumentDisplayBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "heading") return `## ${block.text}`;
      if (block.type === "label") return `${block.text} :`;
      if (block.type === "list") return block.items.map((item) => `• ${item}`).join("\n");
      if (block.type === "quote") return block.text;
      return block.text;
    })
    .join("\n\n");
}

function stripInlineMarkers(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}
