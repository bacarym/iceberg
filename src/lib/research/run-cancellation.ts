const activeControllers = new Map<string, AbortController>();

export function hasActiveRunCancellationScope(runId: string): boolean {
  return activeControllers.has(runId);
}

export function startRunCancellationScope(runId: string): AbortSignal {
  const previous = activeControllers.get(runId);
  previous?.abort();

  const controller = new AbortController();
  activeControllers.set(runId, controller);
  return controller.signal;
}

export function cancelRunScope(runId: string): boolean {
  const controller = activeControllers.get(runId);
  if (!controller) return false;
  controller.abort();
  return true;
}

export function clearRunCancellationScope(
  runId: string,
  signal?: AbortSignal,
): void {
  const current = activeControllers.get(runId);
  if (signal && current?.signal !== signal) return;
  activeControllers.delete(runId);
}

export function clearAllRunCancellationScopesForTests(): void {
  for (const controller of activeControllers.values()) {
    controller.abort();
  }
  activeControllers.clear();
}
