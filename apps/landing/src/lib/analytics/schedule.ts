const IDLE_TIMEOUT_MS = 2500;
const FALLBACK_DELAY_MS = 250;

const whenIdle = (run: () => void) => {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => run(), { timeout: IDLE_TIMEOUT_MS });
    return;
  }

  window.setTimeout(run, FALLBACK_DELAY_MS);
};

export const afterPageInteractive = (run: () => void) => {
  if (document.readyState === "complete") {
    whenIdle(run);
    return;
  }

  window.addEventListener("load", () => whenIdle(run), { once: true });
};
