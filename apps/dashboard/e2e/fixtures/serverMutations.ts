import type { Page } from "@playwright/test";

interface E2eServerMutationControl {
  hasOutstandingServerMutations: boolean;
  waitForServerMutations: (options?: { signal?: AbortSignal; timeoutMs?: number }) => Promise<void>;
}

type E2eWindow = Window & {
  __REINTERSECT_E2E_SERVER_MUTATIONS__?: E2eServerMutationControl;
};

export const awaitServerMutations = async (page: Page) => {
  await page.evaluate(async () => {
    const control = (window as E2eWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__;
    if (!control) throw new Error("E2E Zero mutation control is unavailable");

    await control.waitForServerMutations({ timeoutMs: 15_000 });
  });
};

export const settlePendingServerMutations = async (page: Page) => {
  if (page.url() === "about:blank") return;

  await page.waitForFunction(
    () => (window as E2eWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__ !== undefined,
    undefined,
    { timeout: 5000 },
  );

  const hasOutstandingMutation = await page.evaluate(() => {
    const control = (window as E2eWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__;
    if (!control) throw new Error("E2E Zero mutation control is unavailable");

    return control.hasOutstandingServerMutations;
  });

  if (hasOutstandingMutation) await awaitServerMutations(page);
};
