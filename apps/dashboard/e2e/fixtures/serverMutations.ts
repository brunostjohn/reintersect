import type { Page } from "@playwright/test";

interface E2eServerMutationControl {
  waitForServerMutations: (signal?: AbortSignal) => Promise<void>;
}

type E2eWindow = Window & {
  __REINTERSECT_E2E_SERVER_MUTATIONS__?: E2eServerMutationControl;
};

export const awaitServerMutations = async (page: Page) => {
  await page.evaluate(async () => {
    const control = (window as E2eWindow).__REINTERSECT_E2E_SERVER_MUTATIONS__;
    if (!control) throw new Error("E2E Zero mutation control is unavailable");

    await control.waitForServerMutations(AbortSignal.timeout(15_000));
  });
};
