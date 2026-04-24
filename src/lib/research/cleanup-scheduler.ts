import { cleanupStaleRuns } from "./run-store";

// Module-scoped debounce timestamp. Cleanup is opportunistic — each inbound
// research API request calls `maybeCleanup()` at the start of its handler;
// only the first call past the debounce window actually triggers the sweep.
let lastRunAt = 0;

// Minimum interval between two actual cleanup sweeps.
const DEBOUNCE_MS = 60 * 60 * 1000; // 1 hour

// Defaults exported so tests / callers can opt into a shorter TTL if needed.
export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Best-effort cleanup of stale runs on `.runs/`.
 *
 * Called at the start of research API routes. Debounced to at most once per
 * hour per process so the cost is negligible. Errors are swallowed — cleanup
 * never blocks a request.
 */
export async function maybeCleanup(
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastRunAt < DEBOUNCE_MS) return;
  lastRunAt = nowMs;
  try {
    await cleanupStaleRuns(ttlMs);
  } catch (err) {
    console.warn("cleanup-scheduler: cleanupStaleRuns failed", err);
  }
}

/** Test helper — resets the debounce timestamp. */
export function _resetCleanupScheduler(): void {
  lastRunAt = 0;
}
