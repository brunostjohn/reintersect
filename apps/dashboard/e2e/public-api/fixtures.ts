import { test as base } from "@playwright/test";
import { createPublicApiKeys, revokePublicApiKeys } from "$e2e/public-api/apiKeys";
import { cleanupPublicApiGraph, createPublicApiGraph } from "$e2e/public-api/database";
import { PUBLIC_API_BASE_URL, type PublicApiFixtures } from "$e2e/public-api/types";

const DASHBOARD_ORIGIN = process.env.DASHBOARD_URL ?? "http://localhost:5177";

export const test = base.extend<PublicApiFixtures>({
  authRequest: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({
      baseURL: PUBLIC_API_BASE_URL,
      extraHTTPHeaders: { Origin: DASHBOARD_ORIGIN },
      storageState: "e2e/.auth/admin.json",
    });

    await use(request);
    await request.dispose();
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a fixture dependency object
  publicApiGraph: async ({}, use) => {
    const graph = await createPublicApiGraph();

    await use(graph);
    await cleanupPublicApiGraph(graph);
  },
  publicApiKeys: async ({ authRequest }, use) => {
    const keys = await createPublicApiKeys(authRequest);

    await use(keys);
    await revokePublicApiKeys(authRequest, keys);
  },
});

export { expect } from "@playwright/test";
