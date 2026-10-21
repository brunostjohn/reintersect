import { installVirtPageCapture, readVirtPageEvents } from "$e2e/fixtures/virtPageEvents";
import { expect, expectNoBoundary, settleSurface, test } from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

const DETAIL_MARGIN = 1.5;
const HEADROOM_JITTER_ROWS = 2;

interface ScrollHealth {
  sampledFrames: number;
  starvedFrames: number;
  placeholderFrames: number;
  furthestVisibleIndex: number;
}

for (const surface of MIGRATED_SURFACES) {
  test(`${surface.name} pages ahead of the viewport during a steady scroll`, async ({
    virtualContext,
  }) => {
    test.setTimeout(120_000);
    const page = await virtualContext.newPage();
    await installVirtPageCapture(page);
    await page.goto(surface.url, { waitUntil: "load" });
    await settleSurface(page);

    const initialEvents = await readVirtPageEvents(page);
    const scrollStartCount = initialEvents.length;
    const targetIndex = Math.max(
      surface.pageSize,
      ...initialEvents.map((event) => event.targetFirstIndex + event.limit),
    );
    const health: ScrollHealth = await page.evaluate(
      (requiredIndex) =>
        new Promise<ScrollHealth>((resolve) => {
          const main = document.getElementById("main-content");
          if (!main) throw new Error("main-content missing");
          let sampledFrames = 0;
          let starvedFrames = 0;
          let placeholderFrames = 0;
          const progress = { furthestVisibleIndex: -1 };
          const start = performance.now();

          const isPlaceholder = (wrapper: Element) => {
            const child = wrapper.firstElementChild;
            return (
              child === null ||
              child.getAttribute("aria-hidden") === "true" ||
              child.hasAttribute("data-zero-virtual-placeholder")
            );
          };

          const viewportUnloaded = (wrappers: Element[]) => {
            const bounds = main.getBoundingClientRect();
            const intersecting = wrappers.filter((wrapper) => {
              const rect = wrapper.getBoundingClientRect();
              return rect.bottom > bounds.top && rect.top < bounds.bottom;
            });
            if (intersecting.length === 0) {
              return document.querySelector("[data-virtual-sizer]") !== null;
            }
            return intersecting.some(isPlaceholder);
          };

          const starved = (wrappers: Element[]) => {
            let windowEnd = -1;
            let lastVisible = -1;
            for (const wrapper of wrappers) {
              const index = Number(wrapper.getAttribute("data-vrow-index"));
              windowEnd = Math.max(windowEnd, index);
              const rect = wrapper.getBoundingClientRect();
              if (rect.top < innerHeight && rect.bottom > 0) {
                lastVisible = Math.max(lastVisible, index);
                progress.furthestVisibleIndex = Math.max(progress.furthestVisibleIndex, index);
              }
            }
            return lastVisible >= 0 && windowEnd - lastVisible <= 0;
          };

          const sample = () => {
            const wrappers = [...document.querySelectorAll("[data-vrow-key]")];
            sampledFrames++;
            if (viewportUnloaded(wrappers)) placeholderFrames++;
            if (wrappers.length > 0 && starved(wrappers)) starvedFrames++;
          };

          const tick = (previousTime: number) => {
            const now = performance.now();
            sample();
            main.scrollTop += Math.min((now - previousTime) * 0.84, main.clientHeight / 10);
            const running =
              now - start < 90_000 &&
              progress.furthestVisibleIndex < requiredIndex &&
              main.scrollTop < main.scrollHeight - main.clientHeight - 10;
            if (running) requestAnimationFrame(() => tick(now));
            else resolve({ sampledFrames, starvedFrames, placeholderFrames, ...progress });
          };
          requestAnimationFrame(() => tick(start));
        }),
      targetIndex,
    );

    expect(health.furthestVisibleIndex).toBeGreaterThanOrEqual(targetIndex);
    expect(health.sampledFrames).toBeGreaterThan(0);
    expect(health.starvedFrames).toBeLessThanOrEqual(3);
    expect(health.placeholderFrames).toBeLessThanOrEqual(3);

    const scrollEvents = (await readVirtPageEvents(page)).slice(scrollStartCount);
    const tailEvents = scrollEvents.filter((event) => event.role === "away");
    expect(tailEvents.length).toBeGreaterThan(0);
    for (const event of tailEvents) {
      expect(event.targetFirstIndex - 1 - event.viewportEndIndex).toBeGreaterThanOrEqual(
        Math.ceil(DETAIL_MARGIN * event.visibleRows) - HEADROOM_JITTER_ROWS,
      );
    }

    await expectNoBoundary(page);
  });
}
