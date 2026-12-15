/** Serialize outbox work and remember requests that arrive while it is running. */
export function createOutboxRunner<T>(
  canRun: (request: T) => boolean,
  drain: (request: T) => Promise<boolean>,
) {
  let running = false;
  let pending: T | undefined;
  return async (request: T): Promise<void> => {
    if (!canRun(request)) return;
    if (running) {
      pending = request;
      return;
    }
    running = true;
    try {
      let next: T | undefined = request;
      while (next !== undefined && canRun(next)) {
        pending = undefined;
        // A transient failure stops the drain; the normal retry timer will
        // try again rather than spinning while offline or rate limited.
        if (!(await drain(next))) break;
        next = pending;
      }
    } finally {
      pending = undefined;
      running = false;
    }
  };
}
