import {
  installVirtPageCapture,
  readVirtPageEvents,
  type VirtPageEvent,
} from "$e2e/fixtures/virtPageEvents";
import { expect, expectNoBoundary, settleSurface, test } from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

for (const surface of MIGRATED_SURFACES) {
  test(`paging requests stay disciplined on ${surface.name}`, async ({ virtualContext }) => {
    test.setTimeout(150_000);
    const page = await virtualContext.newPage();
    await installVirtPageCapture(page);

    await page.goto(surface.url, { waitUntil: "load" });
    await settleSurface(page);

    await page.evaluate(() => {
      const wedges: number[] = [];
      Object.assign(window, { __wedges: wedges });
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      const events = (window as unknown as { __virtPages: { t: number }[] }).__virtPages;
      let stretchStart: number | null = null;
      const isPlaceholder = (wrapper: Element) => {
        const child = wrapper.firstElementChild;
        return (
          child === null ||
          child.getAttribute("aria-hidden") === "true" ||
          child.hasAttribute("data-zero-virtual-placeholder")
        );
      };
      const viewportUnloaded = () => {
        const bounds = main.getBoundingClientRect();
        const intersecting = [...document.querySelectorAll("[data-vrow-key]")].filter((wrapper) => {
          const rect = wrapper.getBoundingClientRect();
          return rect.bottom > bounds.top && rect.top < bounds.bottom;
        });
        if (intersecting.length === 0) {
          return document.querySelector("[data-virtual-sizer]") !== null;
        }
        return intersecting.some(isPlaceholder);
      };
      const absorb = (t: number, unloaded: boolean) => {
        if (!unloaded) {
          stretchStart = null;
          return;
        }
        if (stretchStart === null) stretchStart = t;
        const lastEvent = events.length > 0 ? events[events.length - 1].t : 0;
        const since = Math.max(stretchStart, lastEvent);
        if (t - since > 3000) {
          wedges.push(Math.round(t - since));
          stretchStart = null;
        }
      };
      const sample = (t: number) => {
        absorb(t, viewportUnloaded());
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const main = document.getElementById("main-content");
          if (!main) throw new Error("main-content missing");
          const start = performance.now();
          const step = () => {
            main.scrollTop += 18;
            if (performance.now() - start < 12_000) requestAnimationFrame(step);
            else resolve();
          };
          requestAnimationFrame(step);
        }),
    );

    const parkStartCount = (await readVirtPageEvents(page)).length;
    await page.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      main.scrollTop = main.scrollHeight * 0.5;
    });
    await page.waitForTimeout(6000);

    const events = await readVirtPageEvents(page);
    expect(events.length).toBeGreaterThan(0);

    const byRole = new Map<string, VirtPageEvent[]>();
    for (const event of events) {
      const list = byRole.get(event.role) ?? [];
      list.push(event);
      byRole.set(event.role, list);
    }
    const consecutiveDuplicates = [...byRole.values()].flatMap((list) =>
      list.filter((event, at) => {
        if (at === 0) return false;
        const previous = list[at - 1];
        return (
          previous.dir === event.dir &&
          previous.startKey === event.startKey &&
          previous.limit === event.limit
        );
      }),
    );
    expect(consecutiveDuplicates).toEqual([]);

    const concurrentDuplicates = events.filter((event, at) =>
      events.some(
        (other, otherAt) =>
          otherAt < at &&
          other.role === event.role &&
          other.dir === event.dir &&
          other.startKey === event.startKey &&
          other.limit === event.limit &&
          event.t - other.t < 2000,
      ),
    );
    expect(concurrentDuplicates).toEqual([]);

    const parkEvents = events.slice(parkStartCount);
    const alternations = parkEvents.filter(
      (event, at) => at > 0 && event.dir !== parkEvents[at - 1].dir,
    ).length;
    expect(alternations).toBeLessThanOrEqual(2);

    const wedges = await page.evaluate(
      () => (window as unknown as { __wedges: number[] }).__wedges,
    );
    expect(wedges).toEqual([]);

    await expectNoBoundary(page);
  });
}
