import { installVirtPageCapture, readVirtPageEvents } from "$e2e/fixtures/virtPageEvents";
import {
  expect,
  expectNoBoundary,
  settleSurface,
  tailEdgeState,
  test,
} from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

const MAX_ROUNDS = 24;
const QUIET_ROUNDS = 2;
const EDGE_PROVE_DIP_PX = 400;

for (const surface of MIGRATED_SURFACES) {
  test(`parking at the tail keeps expanding the list until the end is proven on ${surface.name}`, async ({
    virtualContext,
  }) => {
    test.setTimeout(120_000);
    const page = await virtualContext.newPage();
    await installVirtPageCapture(page);
    await page.goto(surface.url, { waitUntil: "load" });
    await settleSurface(page);
    await page.waitForTimeout(1500);

    const heights: number[] = [];
    const readHeight = () =>
      page.evaluate(() => document.getElementById("main-content")?.scrollHeight ?? 0);
    const parkAtBottom = () =>
      page.evaluate(() => {
        const main = document.getElementById("main-content");
        if (main) main.scrollTop = main.scrollHeight;
      });

    heights.push(await readHeight());
    const state = { quiet: 0 };
    for (const _ of Array.from({ length: MAX_ROUNDS }).keys()) {
      await parkAtBottom();
      await page.waitForTimeout(1200);
      const height = await readHeight();
      const previous = heights.at(-1) ?? 0;
      expect(height).toBeGreaterThanOrEqual(previous - EDGE_PROVE_DIP_PX);
      state.quiet = height === previous ? state.quiet + 1 : 0;
      heights.push(height);
      if (state.quiet >= QUIET_ROUNDS) break;
    }

    expect(heights.at(-1) ?? 0).toBeGreaterThan((heights[0] ?? 0) * 1.5);

    const tail = await tailEdgeState(page);
    expect(tail.real).toBe(true);
    expect(tail.gap).toBeLessThanOrEqual(4);

    const events = await readVirtPageEvents(page);
    const away = events.filter((event) => event.role === "away");
    expect(away.length).toBeGreaterThanOrEqual(3);
    for (const event of away) {
      expect(event.startKey).not.toBe("null");
    }

    await expectNoBoundary(page);
  });
}
