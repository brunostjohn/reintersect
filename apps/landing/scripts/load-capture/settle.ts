import type { Page } from "@playwright/test";

export const SETTLE_TIMEOUT_MS = 30_000;

export const SECTION_SETTLE_CAP_MS = 3000;

export interface SettleOptions {
  page: Page;
  quietMs: number;
  settleMs: number;
}

export const waitForSettled = async ({ page, quietMs, settleMs }: SettleOptions) => {
  const settleTimedOut = await page
    .waitForFunction(
      (quiet) => {
        const capture = window.__loadCapture;
        if (!capture) return false;
        const now = performance.now();
        return (
          document.readyState === "complete" &&
          capture.allFontsApplied() &&
          capture.marks.dither &&
          now - capture.state.lastShiftAt > quiet &&
          now - capture.state.lastMutationAt > quiet
        );
      },
      quietMs,
      { timeout: SETTLE_TIMEOUT_MS, polling: 100 },
    )
    .then(() => false)
    .catch(() => true);

  await page.waitForTimeout(settleMs);
  return settleTimedOut;
};

export interface SectionSettleOptions {
  page: Page;
  quietMs: number;
}

export const waitForSectionSettled = ({ page, quietMs }: SectionSettleOptions) =>
  page
    .waitForFunction(
      (quiet) => {
        const capture = window.__loadCapture;
        return Boolean(capture) && performance.now() - capture.state.lastShiftAt > quiet;
      },
      quietMs,
      { timeout: SECTION_SETTLE_CAP_MS, polling: 100 },
    )
    .then(() => false)
    .catch(() => true);
