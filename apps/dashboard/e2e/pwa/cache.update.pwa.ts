import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { createCacheFixture } from "./cacheFixture";

const testWithCache = test.extend<{ cacheFixture: Awaited<ReturnType<typeof createCacheFixture>> }>(
  {
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured fixture argument
    cacheFixture: async ({}, use) => {
      const port = Number(process.env.STACK_E2E_DASHBOARD_PORT);
      if (!port) throw new Error("Run PWA tests through pnpm stack e2e");
      const fixture = await createCacheFixture(port);
      try {
        await use(fixture);
      } finally {
        await fixture.close();
      }
    },
  },
);

const update = (page: Page) =>
  page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update();
  });

const workerState = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return { waiting: registration?.waiting?.state, installing: registration?.installing?.state };
  });

const installA = async (page: Page, origin: string) => {
  await page.goto(`${origin}/auth`);
  await expect(page.getByRole("heading", { name: "Build A A" })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Build A A" })).toBeVisible();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
};

testWithCache(
  "defers B while C installs, preserves C's reused A chunk, and boots D after deployment",
  async ({ page, cacheFixture }) => {
    await installA(page, cacheFixture.origin);
    cacheFixture.deploy("B");
    await update(page);
    await expect.poll(() => workerState(page)).toMatchObject({ waiting: "installed" });

    cacheFixture.deploy("C", true);
    await update(page);
    await expect.poll(cacheFixture.installBlocked).toBe(true);
    await page.getByRole("button", { name: "Apply update" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-outcome", "installing");
    await expect(page.getByRole("heading", { name: "Build A A" })).toBeVisible();
    expect(await workerState(page)).toEqual({ waiting: "installed", installing: "installing" });

    const reply = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return new Promise<string>((done) => {
        navigator.serviceWorker.addEventListener("message", (event) => done(event.data.type), {
          once: true,
        });
        registration?.waiting?.postMessage({ type: "SKIP_WAITING" });
      });
    });
    expect(reply).toBe("UPDATE_DEFERRED");

    cacheFixture.releaseInstall();
    await expect
      .poll(() => workerState(page))
      .toEqual({ waiting: "installed", installing: undefined });
    await page.getByRole("button", { name: "Apply update" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-outcome", "controller-changed");
    expect(
      await page.evaluate(async () => (await caches.match("/shared.A.js")) !== undefined),
    ).toBe(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Build C A" })).toBeVisible();

    cacheFixture.deploy("D");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Build D D" })).toBeVisible();
  },
);

testWithCache(
  "root and deep refresh escape stale HTML and a missing module without clearing caches",
  async ({ page, context, cacheFixture }) => {
    await installA(page, cacheFixture.origin);
    await page.evaluate(async () => {
      const name = (await caches.keys()).find((key) => key.includes("precache"));
      if (!name) throw new Error("Missing precache");
      await (await caches.open(name)).delete("/shared.A.js");
    });
    cacheFixture.deploy("D", true);
    for (const path of ["/", "/auth/deep?from=refresh"]) {
      await page.goto(`${cacheFixture.origin}${path}`);
      await expect(page.getByRole("heading", { name: "Build D D" })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: "Build D D" })).toBeVisible();
    }
    const second = await context.newPage();
    await second.goto(`${cacheFixture.origin}/another-tab`);
    await expect(second.getByRole("heading", { name: "Build D D" })).toBeVisible();
    expect(
      await page.evaluate(async () => (await caches.match("/?__WB_REVISION__=A"))?.text()),
    ).toContain("/entry.A.js");
  },
);

testWithCache(
  "offline root and deep navigations boot the active precached shell",
  async ({ page, context, cacheFixture }) => {
    await installA(page, cacheFixture.origin);
    await context.setOffline(true);
    for (const path of ["/", "/auth/deep"]) {
      await page.goto(`${cacheFixture.origin}${path}`);
      await expect(page.getByRole("heading", { name: "Build A A" })).toBeVisible();
    }
  },
);
