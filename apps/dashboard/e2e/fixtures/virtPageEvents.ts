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

export const installVirtPageCapture = (page: Page) =>
  page.addInitScript(() => {
    const events: VirtPageEvent[] = [];
    Object.assign(window, { __virtPages: events });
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
    const original = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function dispatchEventProbe(event: Event) {
      if (event.type === "virt:page" && this instanceof Element) {
        const detail = (event as CustomEvent).detail as
          | {
              role?: unknown;
              dir?: unknown;
              start?: unknown;
              limit?: unknown;
              generation?: unknown;
              targetFirstIndex?: unknown;
            }
          | undefined;
        if (detail !== undefined) {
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
        }
      }
      return original.call(this, event);
    };
  });

export const readVirtPageEvents = (page: Page): Promise<VirtPageEvent[]> =>
  page.evaluate(() => (window as unknown as { __virtPages: VirtPageEvent[] }).__virtPages.slice());
