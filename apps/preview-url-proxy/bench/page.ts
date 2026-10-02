import type { PageTimings } from "./types.ts";

export const pageTimings = (fcpWaitMs: number) =>
  new Promise<PageTimings>((resolve) => {
    const [navigation] = performance
      .getEntriesByType("navigation")
      .filter((entry) => entry instanceof PerformanceNavigationTiming);
    const finish = (fcpMs: number | null) => {
      observer.disconnect();
      resolve({ navigationMs: navigation?.loadEventStart ?? null, fcpMs });
    };
    const observer = new PerformanceObserver((list) => {
      const [paint] = list.getEntriesByName("first-contentful-paint");
      if (paint) finish(paint.startTime);
    });

    observer.observe({ type: "paint", buffered: true });
    setTimeout(() => finish(null), fcpWaitMs);
  });

export const readyAt = (selector: string) =>
  document.querySelector(selector)?.checkVisibility() ? performance.now() : null;
