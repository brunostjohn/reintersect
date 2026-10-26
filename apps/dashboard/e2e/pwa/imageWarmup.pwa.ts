import type { WarmImage } from "$lib/prefetches/types";
import { expect, test } from "@playwright/test";
import { createImageWarmupFixture } from "./imageWarmupFixture";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  "base64",
);

interface ImageFixtures {
  fixture: Awaited<ReturnType<typeof createImageWarmupFixture>>;
}

const testWithImages = test.extend<ImageFixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixtures
  fixture: async ({}, use) => {
    const port = Number(process.env.STACK_E2E_DASHBOARD_PORT);
    if (!port) throw new Error("Run through pnpm stack e2e");
    const fixture = await createImageWarmupFixture(port);
    try {
      await use(fixture);
    } finally {
      await fixture.close();
    }
  },
});

const IMAGE = "https://avatar.vercel.sh/warmup-fixture";

interface WarmupWindow extends Window {
  warm: (images: readonly WarmImage[]) => Promise<void>;
}

testWithImages(
  "warms native pictures, deduplicates and reuses persistent bytes after reload",
  async ({ page, context, fixture }) => {
    const requests: string[] = [];
    await context.route("https://avatar.vercel.sh/**", async (route) => {
      requests.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: PNG,
        headers: { "cache-control": "no-store" },
      });
    });
    await page.goto(fixture.origin);
    await page.waitForFunction(() => navigator.serviceWorker.controller && "warm" in window);
    const descriptor = {
      src: `${IMAGE}-fallback`,
      sizes: "100px",
      sources: [
        { type: "image/not-supported", srcset: `${IMAGE}-unsupported 200w` },
        { type: "image/png", srcset: `${IMAGE}-small 200w, ${IMAGE}-large 1000w` },
      ],
    };
    await page.evaluate(async (image) => {
      const app = window as unknown as WarmupWindow;
      await Promise.all([app.warm([image]), app.warm([image])]);
      await app.warm([image]);
    }, descriptor);
    expect(requests).toEqual([`${IMAGE}-small`]);
    expect(await page.locator('link[rel="preload"], picture').count()).toBe(0);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller && "warm" in window);
    await page.evaluate((image) => (window as unknown as WarmupWindow).warm([image]), descriptor);
    expect(requests).toEqual([`${IMAGE}-small`]);
  },
);

testWithImages(
  "evicts opaque failures so a later visit can download a healthy banner",
  async ({ page, context, fixture }) => {
    const attempts: string[] = [];
    await context.route("https://avatar.vercel.sh/**", async (route) => {
      attempts.push(route.request().url());
      await route.fulfill(
        attempts.length === 1
          ? { status: 503, body: "temporarily unavailable" }
          : { status: 200, contentType: "image/png", body: PNG },
      );
    });
    await page.goto(fixture.origin);
    await page.waitForFunction(() => navigator.serviceWorker.controller && "warm" in window);
    await page.evaluate((src) => (window as unknown as WarmupWindow).warm([{ src }]), IMAGE);
    expect(
      await page.evaluate(
        async (src) =>
          (await caches.open("reintersect-generated-banners")).match(src).then(Boolean),
        IMAGE,
      ),
    ).toBe(false);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller && "warm" in window);
    await page.evaluate((src) => (window as unknown as WarmupWindow).warm([{ src }]), IMAGE);
    expect(attempts).toHaveLength(2);
    expect(
      await page.evaluate(
        async (src) =>
          (await caches.open("reintersect-generated-banners")).match(src).then(Boolean),
        IMAGE,
      ),
    ).toBe(true);
  },
);
