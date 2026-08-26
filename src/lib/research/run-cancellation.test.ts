import { afterEach, describe, expect, it } from "vitest";
import {
  cancelRunScope,
  clearAllRunCancellationScopesForTests,
  clearRunCancellationScope,
  startRunCancellationScope,
} from "./run-cancellation";

describe("run cancellation scopes", () => {
  afterEach(() => clearAllRunCancellationScopesForTests());

  it("creates and cancels a signal by run id", () => {
    const signal = startRunCancellationScope("run-1");

    expect(signal.aborted).toBe(false);
    expect(cancelRunScope("run-1")).toBe(true);
    expect(signal.aborted).toBe(true);
  });

  it("aborts a previous scope when the same run starts again", () => {
    const first = startRunCancellationScope("run-1");
    const second = startRunCancellationScope("run-1");

    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
  });

  it("clears only the requested run and reports unknown cancellations", () => {
    startRunCancellationScope("run-1");
    const second = startRunCancellationScope("run-2");

    clearRunCancellationScope("run-1");

    expect(cancelRunScope("run-1")).toBe(false);
    expect(cancelRunScope("run-2")).toBe(true);
    expect(second.aborted).toBe(true);
  });
});
