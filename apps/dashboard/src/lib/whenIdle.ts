export const whenIdle = (run: () => void, timeoutMs: number) => {
  if (typeof requestIdleCallback !== "function") {
    const timer = setTimeout(run, 0);

    return () => clearTimeout(timer);
  }

  const handle = requestIdleCallback(run, { timeout: timeoutMs });

  return () => cancelIdleCallback(handle);
};
