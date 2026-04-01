import { test as base } from "@playwright/test";
import { createSvelteLocatorEngine } from "$e2e/fixtures/svelteLocator";

export const test = base.extend<{}, { selectorRegistration: void }>({
  selectorRegistration: [
    async ({ playwright }, use) => {
      await playwright.selectors.register("svelte", createSvelteLocatorEngine);
      await use();
    },
    { scope: "worker", auto: true },
  ],
});
