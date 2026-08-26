import type { Message } from "@/types";

export function earliestArtifactTimestamp(
  brief?: { generatedAt?: string } | null,
  backlog?: { generatedAt?: string } | null,
): string | null {
  const times = [brief?.generatedAt, backlog?.generatedAt].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  if (times.length === 0) return null;
  return times.reduce((earliest, current) =>
    Date.parse(current) < Date.parse(earliest) ? current : earliest,
  );
}

function timestampMs(value: Date | string | undefined): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") return Date.parse(value);
  return Number.NaN;
}

export function splitConversationAroundArtifacts(
  messages: Message[],
  artifactGeneratedAt?: string | null,
): { before: Message[]; after: Message[] } {
  if (!artifactGeneratedAt) {
    return { before: messages, after: [] };
  }
  const cutoff = Date.parse(artifactGeneratedAt);
  if (Number.isNaN(cutoff)) {
    return { before: messages, after: [] };
  }

  let firstAfter = messages.findIndex((message) => {
    const ts = timestampMs(message.timestamp);
    return !Number.isNaN(ts) && ts > cutoff;
  });

  if (firstAfter === -1) {
    const last = messages[messages.length - 1];
    firstAfter = last?.role === "user" ? messages.length - 1 : -1;
  } else if (firstAfter > 0 && messages[firstAfter - 1]?.role === "user") {
    firstAfter -= 1;
  }

  if (firstAfter === -1) {
    return { before: messages, after: [] };
  }

  return {
    before: messages.slice(0, firstAfter),
    after: messages.slice(firstAfter),
  };
}
