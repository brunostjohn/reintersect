import type { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { E2E_CIRCLE_CHAT_MARKER } from "$e2e/fixtures/circleSurface";
import { setWorkspaceCircleChat } from "$e2e/fixtures/db";
import { signInThroughUI } from "$e2e/fixtures/users";

export interface CircleChatOff {
  organizationId: string;
  prepareContext: (context: BrowserContext) => Promise<void>;
  newContext: (browser: Browser, options?: BrowserContextOptions) => Promise<BrowserContext>;
  loginAs: (browser: Browser, email: string) => Promise<Page>;
}

export const markContextOff = async (context: BrowserContext) => {
  await context.addInitScript(
    (marker) => Object.assign(window, { [marker]: false }),
    E2E_CIRCLE_CHAT_MARKER,
  );
};

const newContextOff = async (browser: Browser, options: BrowserContextOptions = {}) => {
  const context = await browser.newContext({ ...DESKTOP_CONTEXT_OPTIONS, ...options });

  await markContextOff(context);

  return context;
};

export const switchOffCircleChat = async (organizationId: string): Promise<CircleChatOff> => {
  await setWorkspaceCircleChat({ circleChat: "off", organizationId });

  return {
    organizationId,
    prepareContext: markContextOff,
    newContext: newContextOff,
    loginAs: async (browser, email) => signInThroughUI(await newContextOff(browser), email),
  };
};

export const switchOnWorkerChatJobs = (organizationId: string) =>
  setWorkspaceCircleChat({ circleChat: "workerOn", organizationId });
