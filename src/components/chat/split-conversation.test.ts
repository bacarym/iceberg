import { describe, expect, it } from "vitest";
import type { Message } from "@/types";
import {
  earliestArtifactTimestamp,
  splitConversationAroundArtifacts,
} from "./split-conversation";

function message(
  id: string,
  at: string,
  content = id,
  role: Message["role"] = "user",
): Message {
  return {
    id,
    role,
    content,
    phase: "solution",
    timestamp: new Date(at),
  };
}

describe("earliestArtifactTimestamp", () => {
  it("returns the earliest brief or backlog time", () => {
    expect(
      earliestArtifactTimestamp(
        { generatedAt: "2026-08-23T12:00:00.000Z" },
        { generatedAt: "2026-08-23T11:00:00.000Z" },
      ),
    ).toBe("2026-08-23T11:00:00.000Z");
  });

  it("returns null when no artifact exists", () => {
    expect(earliestArtifactTimestamp(null, undefined)).toBeNull();
  });
});

describe("splitConversationAroundArtifacts", () => {
  const beforeBrief = message(
    "before",
    "2026-08-23T10:00:00.000Z",
    "Level 5 is complete.",
    "assistant",
  );
  const afterBrief = message(
    "after",
    "2026-08-23T12:00:00.000Z",
    "Can we add a waitlist?",
  );

  it("keeps every message before the artifact when none is newer", () => {
    expect(
      splitConversationAroundArtifacts(
        [beforeBrief],
        "2026-08-23T11:00:00.000Z",
      ),
    ).toEqual({ before: [beforeBrief], after: [] });
  });

  it("moves replies sent after the brief below the artifact", () => {
    expect(
      splitConversationAroundArtifacts(
        [beforeBrief, afterBrief],
        "2026-08-23T11:00:00.000Z",
      ),
    ).toEqual({ before: [beforeBrief], after: [afterBrief] });
  });

  it("keeps the full thread together when there is no artifact", () => {
    expect(
      splitConversationAroundArtifacts([beforeBrief, afterBrief], null),
    ).toEqual({ before: [beforeBrief, afterBrief], after: [] });
  });

  it("accepts timestamps revived from localStorage as strings", () => {
    const revived = {
      ...afterBrief,
      timestamp: "2026-08-23T12:00:00.000Z" as unknown as Date,
    };
    expect(
      splitConversationAroundArtifacts(
        [beforeBrief, revived],
        "2026-08-23T11:00:00.000Z",
      ),
    ).toEqual({ before: [beforeBrief], after: [revived] });
  });

  it("keeps a trailing user reply below the brief even if it was sent during generation", () => {
    const sentDuringGeneration = message(
      "during",
      "2026-08-23T10:50:00.000Z",
      "Please add a waitlist",
    );
    expect(
      splitConversationAroundArtifacts(
        [beforeBrief, sentDuringGeneration],
        "2026-08-23T11:00:00.000Z",
      ),
    ).toEqual({
      before: [beforeBrief],
      after: [sentDuringGeneration],
    });
  });

  it("pulls the user turn below the brief when the assistant reply arrives after it", () => {
    const sentDuringGeneration = message(
      "during",
      "2026-08-23T10:50:00.000Z",
      "Please add a waitlist",
    );
    const assistantAfter = message(
      "reply",
      "2026-08-23T12:00:00.000Z",
      "A waitlist is a good next step.",
      "assistant",
    );
    expect(
      splitConversationAroundArtifacts(
        [beforeBrief, sentDuringGeneration, assistantAfter],
        "2026-08-23T11:00:00.000Z",
      ),
    ).toEqual({
      before: [beforeBrief],
      after: [sentDuringGeneration, assistantAfter],
    });
  });
});
