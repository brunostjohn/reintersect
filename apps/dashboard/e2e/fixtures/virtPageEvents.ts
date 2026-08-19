import type { Page } from "@playwright/test";

export interface VirtPageEvent {
  t: number;
  role: string;
  dir: string;
  startKey: string;
  limit: number;
  generation: number;
  targetFirstIndex: number;
  viewportEndIndex: number;
  visibleRows: number;
}

export interface VirtParkEvent {
  t: number;
  dir: string;
  startKey: string;
  anchorKey: string | null;
  limit: number;
  generation: number;
}

export const installVirtPageCapture = (page: Page) =>
  page.addInitScript(() => {
    const events: VirtPageEvent[] = [];
    const parks: VirtParkEvent[] = [];
    Object.assign(window, { __virtPages: events, __virtParks: parks });
    const viewportProbe = () => {
      const main = document.getElementById("main-content");
      if (!main) return { endIndex: -1, visibleRows: 0 };
      const bounds = main.getBoundingClientRect();
      let endIndex = -1;
      let visibleRows = 0;
      for (const wrapper of document.querySelectorAll("[data-vrow-index]")) {
        const rect = wrapper.getBoundingClientRect();
        if (rect.bottom > bounds.top && rect.top < bounds.bottom) {
          visibleRows += 1;
          endIndex = Math.max(endIndex, Number(wrapper.getAttribute("data-vrow-index")));
        }
      }
      return { endIndex, visibleRows };
    };
    const recordPark = (
      detail:
        | {
            dir?: unknown;
            start?: unknown;
            anchorKey?: unknown;
            limit?: unknown;
            generation?: unknown;
          }
        | undefined,
    ) => {
      if (detail === undefined) return;
      parks.push({
        t: performance.now(),
        dir: String(detail.dir),
        startKey: JSON.stringify(detail.start ?? null),
        anchorKey: detail.anchorKey === null ? null : String(detail.anchorKey),
        limit: Number(detail.limit),
        generation: Number(detail.generation),
      });
    };
    const recordPage = (
      detail:
        | {
            role?: unknown;
            dir?: unknown;
            start?: unknown;
            limit?: unknown;
            generation?: unknown;
            targetFirstIndex?: unknown;
          }
        | undefined,
    ) => {
      if (detail === undefined) return;
      const probe = viewportProbe();
      events.push({
        t: performance.now(),
        role: String(detail.role),
        dir: String(detail.dir),
        startKey: JSON.stringify(detail.start ?? null),
        limit: Number(detail.limit),
        generation: Number(detail.generation),
        targetFirstIndex: Number(detail.targetFirstIndex),
        viewportEndIndex: probe.endIndex,
        visibleRows: probe.visibleRows,
      });
    };
    const original = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function dispatchEventProbe(event: Event) {
      if (event.type === "virt:park" && this instanceof Element) {
        recordPark((event as CustomEvent).detail);
      }
      if (event.type === "virt:page" && this instanceof Element) {
        recordPage((event as CustomEvent).detail);
      }
      return original.call(this, event);
    };
  });

export const readVirtPageEvents = (page: Page): Promise<VirtPageEvent[]> =>
  page.evaluate(() => (window as unknown as { __virtPages: VirtPageEvent[] }).__virtPages.slice());

export const readVirtParkEvents = (page: Page): Promise<VirtParkEvent[]> =>
  page.evaluate(() => (window as unknown as { __virtParks: VirtParkEvent[] }).__virtParks.slice());
