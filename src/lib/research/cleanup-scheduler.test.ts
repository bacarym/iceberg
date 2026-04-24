import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./run-store", () => ({
  cleanupStaleRuns: vi.fn(async () => 0),
}));

import { cleanupStaleRuns } from "./run-store";
import { maybeCleanup, _resetCleanupScheduler } from "./cleanup-scheduler";

describe("cleanup-scheduler.maybeCleanup", () => {
  beforeEach(() => {
    _resetCleanupScheduler();
    vi.mocked(cleanupStaleRuns).mockClear();
    vi.mocked(cleanupStaleRuns).mockImplementation(async () => 0);
  });

  it("debounces: two quick calls trigger only one underlying cleanup", async () => {
    await maybeCleanup();
    await maybeCleanup();
    await maybeCleanup();
    expect(cleanupStaleRuns).toHaveBeenCalledTimes(1);
  });

  it("passes the provided TTL to the underlying cleanup", async () => {
    const ttl = 42;
    await maybeCleanup(ttl);
    expect(cleanupStaleRuns).toHaveBeenCalledWith(ttl);
  });

  it("swallows errors from the underlying cleanup", async () => {
    vi.mocked(cleanupStaleRuns).mockRejectedValueOnce(new Error("disk full"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(maybeCleanup()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
