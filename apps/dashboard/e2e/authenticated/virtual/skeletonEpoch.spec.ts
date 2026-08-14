import type { Page } from "@playwright/test";
import {
  expect,
  expectNoBoundary,
  settleSurface,
  smoothScrollMainTo,
  test,
} from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

const teleportMainTo = (page: Page, fraction: number) =>
  page.evaluate((target) => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    main.scrollTop = main.scrollHeight * target;
  }, fraction);

for (const surface of MIGRATED_SURFACES) {
  test(`no mounted row regresses from real to skeleton on ${surface.name}`, async ({
    virtualPage,
  }) => {
    test.setTimeout(120_000);
    await virtualPage.goto(surface.url, { waitUntil: "load" });
    await settleSurface(virtualPage);

    await virtualPage.evaluate(() => {
      const flips: string[] = [];
      Object.assign(window, { __epochFlips: flips });
      const isPlaceholder = (wrapper: Element) => {
        const child = wrapper.firstElementChild;
        if (!child) return true;
        return (
          child.getAttribute("aria-hidden") === "true" ||
          child.hasAttribute("data-zero-virtual-placeholder")
        );
      };
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      const states = new WeakMap<Element, { key: string; state: string }>();
      const keyStates = new Map<string, { state: string; visible: boolean }>();
      const scan = () => {
        const bounds = main.getBoundingClientRect();
        const seen = new Set<string>();
        for (const wrapper of document.querySelectorAll("[data-vrow-key]")) {
          const key = wrapper.getAttribute("data-vrow-key") ?? "?";
          const state = isPlaceholder(wrapper) ? "placeholder" : "real";
          const rect = wrapper.getBoundingClientRect();
          const visible = rect.bottom > bounds.top && rect.top < bounds.bottom;
          seen.add(key);
          const previous = states.get(wrapper);
          if (previous?.state === "real" && state === "placeholder" && previous.key === key) {
            flips.push(key);
          }
          const tracked = keyStates.get(key);
          if (
            tracked?.state === "real" &&
            tracked.visible &&
            state === "placeholder" &&
            visible &&
            previous?.key !== key
          ) {
            flips.push(`remount:${key}`);
          }
          states.set(wrapper, { key, state });
          keyStates.set(key, { state, visible });
        }
        for (const [key, tracked] of keyStates) {
          if (!seen.has(key) && tracked.visible) {
            keyStates.set(key, { state: tracked.state, visible: false });
          }
        }
      };
      scan();
      new MutationObserver(scan).observe(main, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });

    await smoothScrollMainTo(virtualPage, 0.5);
    await virtualPage.waitForTimeout(1500);
    await teleportMainTo(virtualPage, 0.9);
    await virtualPage.waitForTimeout(2500);
    await teleportMainTo(virtualPage, 0.1);
    await virtualPage.waitForTimeout(2500);
    await smoothScrollMainTo(virtualPage, 0.4);
    await virtualPage.waitForTimeout(1500);

    const flips = await virtualPage.evaluate(
      () => (window as unknown as { __epochFlips: string[] }).__epochFlips,
    );
    expect(flips).toEqual([]);

    await expectNoBoundary(virtualPage);
  });
}
