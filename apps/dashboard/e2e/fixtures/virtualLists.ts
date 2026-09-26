import type { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { test as base } from "$e2e/fixtures/users";

export const AUSTIN_MEMBER_ID = "cmao5w8gb0000slryuzgzh5fz";
export const FRENS_FEED_URL = "/circles/frens";
export const LOADTEST_THREAD_URL = "/circles/frens/conversation/loadtest-thread-post";
export const DISCUSSION_THREAD_URL = "/circles/all-hands/conversation/luhvy7bjek4hkhsqgbslzfm0";
export const LOADTEST_AGENT_URL = "/agents/loadtestagentconversation";
export const AGENT_KITCHEN_SINK_URL = "/agents/loadtestagentkitchensink";
export const AGENT_PENDING_CHOICE_URL = "/agents/loadtestagentpendingchoice";
export const AGENT_PENDING_CONNECT_URL = "/agents/loadtestagentpendingconnect";
export const AGENT_CONVERSATIONS_URL = "/agents/all";
export const VIRTUAL_SCROLLER_SELECTOR = ".overflow-y-auto, [data-scroll-area-viewport]";

const PICSUM_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

export const interceptPicsum = (context: BrowserContext) =>
  context.route("https://picsum.photos/**", (route) =>
    route.fulfill({ body: PICSUM_PIXEL, contentType: "image/png" }),
  );

export const collectFailures = (page: Page) => {
  const failures: string[] = [];

  page.on("pageerror", (error) => failures.push(String(error).slice(0, 300)));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (
      text === 'Viewport argument key "interactive-widget" not recognized and ignored.' ||
      text.includes("featurebase") ||
      text.includes("Failed to load resource") ||
      text.includes("PostHog") ||
      text.includes("Failed to register the service worker")
    ) {
      return;
    }
    failures.push(`console: ${text.slice(0, 300)}`);
  });
  return failures;
};

export const expectNoBoundary = async (page: Page) => {
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.getByText("Assertion failed")).toHaveCount(0);
};

export const rowPitchPercentiles = (page: Page) =>
  page.evaluate(() => {
    const heights = [...document.querySelectorAll("[data-virtual-sizer] [data-vrow-key]")]
      .map((wrapper) => Math.round(wrapper.getBoundingClientRect().height))
      .filter((height) => height > 0)
      .sort((a, b) => a - b);
    const at = (fraction: number) => heights[Math.floor(heights.length * fraction)] ?? 0;

    return { count: heights.length, p10: at(0.1), p50: at(0.5), p90: at(0.9) };
  });

export const waitForRealRows = (page: Page, minimum = 4) =>
  page.waitForFunction(
    (min) =>
      [...document.querySelectorAll("[data-vrow-key]")].filter((wrapper) => {
        const child = wrapper.firstElementChild;
        return (
          child !== null &&
          child.getAttribute("aria-hidden") !== "true" &&
          !child.hasAttribute("data-zero-virtual-placeholder")
        );
      }).length >= min,
    minimum,
    { timeout: 30_000 },
  );

export const settleSurface = async (page: Page, minimumRows = 4) => {
  await waitForRealRows(page, minimumRows);
  await page.waitForTimeout(600);
  await waitForRealRows(page, minimumRows);
};

const PERMALINK_MISSING_COPY = "That message is no longer available.";

export const waitForPermalinkLanding = async (page: Page, timeout = 30_000) => {
  const target = page.locator("[data-permalink-target]");
  const missing = page.getByText(PERMALINK_MISSING_COPY);

  await expect(target.or(missing).first()).toBeAttached({ timeout });
  if ((await missing.count()) > 0) {
    throw new Error(`permalink resolved missing: "${PERMALINK_MISSING_COPY}"`);
  }
};

export const waitForHydratedTarget = async (page: Page, timeout = 30_000) => {
  await page.waitForFunction(
    () => {
      const wrapper = document.querySelector("[data-permalink-target]");
      if (wrapper === null || getComputedStyle(wrapper).visibility === "hidden") return false;

      const child = wrapper.firstElementChild;
      return (
        child !== null &&
        child.getAttribute("aria-hidden") !== "true" &&
        !child.hasAttribute("data-zero-virtual-placeholder")
      );
    },
    undefined,
    { timeout },
  );

  return page.locator("[data-permalink-target]");
};

export const headEdgeState = (page: Page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-vrow-key]")].sort(
      (a, b) =>
        Number(a.getAttribute("data-vrow-index")) - Number(b.getAttribute("data-vrow-index")),
    );
    const [first] = rows;
    const child = first?.firstElementChild ?? null;
    const real =
      child !== null &&
      child.getAttribute("aria-hidden") !== "true" &&
      !child.hasAttribute("data-zero-virtual-placeholder");
    const index = Number(first?.getAttribute("data-vrow-index"));
    const spacer = document.querySelector('[data-zero-virtual-spacer="before"]');
    if (spacer) return { index, real, gap: Math.round(spacer.getBoundingClientRect().height) };
    const sizer = document.querySelector("[data-virtual-sizer]");
    if (sizer && first) {
      const offset = first.getBoundingClientRect().top - sizer.getBoundingClientRect().top;
      return { index, real, gap: Math.round(offset) };
    }
    return { index, real, gap: -1 };
  });

export const tailEdgeState = (page: Page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-vrow-key]")].sort(
      (a, b) =>
        Number(a.getAttribute("data-vrow-index")) - Number(b.getAttribute("data-vrow-index")),
    );
    const last = rows[rows.length - 1];
    const child = last?.firstElementChild ?? null;
    const real =
      child !== null &&
      child.getAttribute("aria-hidden") !== "true" &&
      !child.hasAttribute("data-zero-virtual-placeholder");
    const spacer = document.querySelector('[data-zero-virtual-spacer="after"]');
    if (spacer) return { real, gap: Math.round(spacer.getBoundingClientRect().height) };
    const sizer = document.querySelector("[data-virtual-sizer]");
    if (!sizer) return { real, gap: -1 };
    const rect = sizer.getBoundingClientRect();
    const contentBottom = [...sizer.querySelectorAll("[data-vrow-key]")].reduce(
      (max, wrapper) => Math.max(max, wrapper.getBoundingClientRect().bottom),
      rect.top,
    );
    return { real, gap: Math.round(rect.bottom - contentBottom) };
  });

export const parkAtEnd = async (page: Page) => {
  let settledHeight = -1;
  for (let attempt = 0; attempt < 40; attempt++) {
    const state = await page.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      main.scrollTop = main.scrollHeight;
      const gap = main.scrollHeight - main.scrollTop - main.clientHeight;
      return { gap, height: main.scrollHeight };
    });
    const tail = await tailEdgeState(page);
    const done = state.gap < 120 && tail.gap < 10;
    if (done && state.height === settledHeight) return;
    settledHeight = done ? state.height : -1;
    await page.waitForTimeout(700);
  }
  throw new Error("list never parked at its end");
};

export const smoothScrollMainTo = (page: Page, fraction: number) =>
  page.evaluate((target) => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    return new Promise<void>((resolve) => {
      const from = main.scrollTop;
      const to = main.scrollHeight * target;
      const start = performance.now();
      const step = () => {
        const progress = Math.min(1, (performance.now() - start) / 900);
        main.scrollTop = from + (to - from) * progress;
        if (progress < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }, fraction);

interface RowClsResult {
  cls: number;
  contentCls: number;
}

export const observeRowCls = (page: Page, windowMs: number): Promise<RowClsResult> =>
  page.evaluate(
    (duration) =>
      new Promise<{ cls: number; contentCls: number }>((resolve) => {
        interface ShiftSource {
          node: Node | null;
          previousRect: DOMRectReadOnly;
          currentRect: DOMRectReadOnly;
        }
        interface ShiftEntry {
          hadRecentInput: boolean;
          value: number;
          sources?: ShiftSource[];
        }
        let cls = 0;
        let contentCls = 0;
        const stable = (source: ShiftSource) => {
          const mechanical =
            source.node instanceof Element &&
            (source.node.hasAttribute("data-zero-virtual-spacer") ||
              source.node.hasAttribute("data-virtual-sizer"));
          const inserted = source.previousRect.width === 0 && source.previousRect.height === 0;
          if (inserted) return true;
          const stationary =
            source.previousRect.x === source.currentRect.x &&
            source.previousRect.y === source.currentRect.y &&
            source.previousRect.width === source.currentRect.width &&
            source.previousRect.height === source.currentRect.height;
          return mechanical || stationary;
        };
        const absorb = (entry: ShiftEntry) => {
          if (entry.hadRecentInput) return;
          cls += entry.value;
          const sources = entry.sources ?? [];
          const mechanicalOnly = sources.length > 0 && sources.every(stable);
          if (!mechanicalOnly) contentCls += entry.value;
        };
        const observer = new PerformanceObserver((list) => {
          for (const raw of list.getEntries()) {
            absorb(raw as unknown as ShiftEntry);
          }
        });
        observer.observe({ type: "layout-shift", buffered: false });
        setTimeout(() => {
          observer.disconnect();
          resolve({
            cls: Number(cls.toFixed(5)),
            contentCls: Number(contentCls.toFixed(5)),
          });
        }, duration);
      }),
    windowMs,
  );

export interface ParkStabilityResult {
  parkSt: number;
  holdFrames: number;
  shiftBursts: { maxDelta: number; frames: number; benign: boolean }[];
  oscillatingFlaps: number;
  minCoverageAfterGrace: number;
  shReversals: number;
  shDrawdown: number;
}

export const observeParkStability = (
  page: Page,
  options: { fraction: number; holdMs: number; graceMs: number },
): Promise<ParkStabilityResult> =>
  page.evaluate(
    ({ fraction, holdMs, graceMs, scrollerSelector }) =>
      new Promise<ParkStabilityResult>((resolve) => {
        const anyRow = document.querySelector("[data-vrow-index]");
        const scroller =
          anyRow?.closest(scrollerSelector) ?? document.getElementById("main-content");
        if (!scroller) throw new Error("no scroller found");
        const frames: {
          t: number;
          st: number;
          sh: number;
          coverage: number;
          rows: { k: string; h: number; top: number; vis: boolean }[];
        }[] = [];
        let parkAt: number | null = null;
        const sample = (t: number) => {
          const bounds = scroller.getBoundingClientRect();
          let covered = 0;
          const rows: { k: string; h: number; top: number; vis: boolean }[] = [];
          for (const wrapper of document.querySelectorAll("[data-vrow-key]")) {
            const child = wrapper.firstElementChild;
            const real =
              child !== null &&
              child.getAttribute("aria-hidden") !== "true" &&
              !child.hasAttribute("data-zero-virtual-placeholder");
            if (!real) continue;
            const rect = wrapper.getBoundingClientRect();
            const overlap = Math.max(
              0,
              Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top),
            );
            covered += overlap;
            rows.push({
              k: wrapper.getAttribute("data-vrow-key") ?? "",
              h: Math.round(rect.height),
              top: Math.round(rect.top),
              vis: overlap > 0,
            });
          }
          frames.push({
            t,
            st: Math.round(scroller.scrollTop),
            sh: scroller.scrollHeight,
            coverage: covered / bounds.height,
            rows,
          });
          if (parkAt !== null && t > parkAt + holdMs) {
            finish();
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);

        const from = scroller.scrollTop;
        const to = scroller.scrollHeight * fraction;
        const t0 = performance.now();
        const step = () => {
          const t = Math.min(1, (performance.now() - t0) / 800);
          scroller.scrollTop = from + (to - from) * (1 - (1 - t) ** 3);
          if (t < 1) requestAnimationFrame(step);
          else requestAnimationFrame(() => (parkAt = performance.now()));
        };
        requestAnimationFrame(step);

        const finish = () => {
          const started = parkAt ?? 0;
          const hold = frames.filter((f) => f.t > started + 50);
          const parkSt = hold[0]?.st ?? -1;

          const shiftEvents: { t: number; d: number }[] = [];
          for (let i = 1; i < hold.length; i++) {
            const prev = new Map(hold[i - 1].rows.filter((r) => r.vis).map((r) => [r.k, r.top]));
            for (const row of hold[i].rows) {
              if (!row.vis) continue;
              const before = prev.get(row.k);
              if (before !== undefined && Math.abs(row.top - before) > 2) {
                shiftEvents.push({ t: hold[i].t, d: row.top - before });
              }
            }
          }
          const bursts: { end: number; deltas: number[] }[] = [];
          for (const event of shiftEvents) {
            const current = bursts[bursts.length - 1];
            if (current && event.t - current.end < 200) {
              current.end = event.t;
              current.deltas.push(event.d);
            } else {
              bursts.push({ end: event.t, deltas: [event.d] });
            }
          }
          const shiftBursts = bursts.map((b) => ({
            maxDelta: b.deltas.reduce((a, d) => (Math.abs(d) > Math.abs(a) ? d : a), 0),
            frames: b.deltas.length,
            benign:
              b.deltas.every((d) => Math.abs(d) <= 16) &&
              new Set(b.deltas.map(Math.sign)).size === 1,
          }));

          const seen = new Map<string, { h: number; since: number; changes: number }>();
          let oscillatingFlaps = 0;
          for (const frame of hold) {
            for (const row of frame.rows) {
              if (!row.vis) {
                seen.delete(row.k);
                continue;
              }
              const prev = seen.get(row.k);
              if (prev === undefined) {
                seen.set(row.k, { h: row.h, since: frame.t, changes: 0 });
              } else if (prev.h !== row.h) {
                if (frame.t - prev.since > 300) {
                  prev.changes++;
                  if (prev.changes >= 2) oscillatingFlaps++;
                }
                seen.set(row.k, { h: row.h, since: prev.since, changes: prev.changes });
              }
            }
            for (const key of [...seen.keys()]) {
              if (!frame.rows.some((r) => r.k === key && r.vis)) seen.delete(key);
            }
          }

          const postGrace = hold.filter((f) => f.t > started + graceMs);
          const minCoverageAfterGrace = postGrace.length
            ? Math.min(...postGrace.map((f) => f.coverage))
            : -1;

          const settleFrames = hold.filter((f) => f.t > started + 1000);
          let peak = 0;
          let shDrawdown = 0;
          let shReversals = 0;
          let lastDirection = 0;
          for (let i = 0; i < settleFrames.length; i++) {
            peak = Math.max(peak, settleFrames[i].sh);
            shDrawdown = Math.max(shDrawdown, peak - settleFrames[i].sh);
            if (i > 0) {
              const delta = settleFrames[i].sh - settleFrames[i - 1].sh;
              if (delta !== 0) {
                const direction = Math.sign(delta);
                if (lastDirection !== 0 && direction !== lastDirection) shReversals++;
                lastDirection = direction;
              }
            }
          }

          resolve({
            parkSt,
            holdFrames: hold.length,
            shiftBursts,
            oscillatingFlaps,
            minCoverageAfterGrace,
            shReversals,
            shDrawdown,
          });
        };
      }),
    { ...options, scrollerSelector: VIRTUAL_SCROLLER_SELECTOR },
  );

export const realRowKeys = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-virtual-sizer] [data-vrow-key]")]
      .filter((wrapper) => {
        const child = wrapper.firstElementChild;
        return child !== null && child.getAttribute("aria-hidden") !== "true";
      })
      .sort(
        (a, b) =>
          Number(a.getAttribute("data-vrow-index")) - Number(b.getAttribute("data-vrow-index")),
      )
      .map((wrapper) => wrapper.getAttribute("data-vrow-key") ?? ""),
  );

export const onscreenLinkHref = async (page: Page, selector: string) => {
  const found = await page.waitForFunction(
    (match) => {
      const main = document.getElementById("main-content");
      if (!main) return null;
      const bounds = main.getBoundingClientRect();
      const link = [...document.querySelectorAll(match)].find((candidate) => {
        const row = candidate.closest("[data-vrow-key]") ?? candidate;
        const rect = row.getBoundingClientRect();
        return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
      });
      return link?.getAttribute("href") ?? null;
    },
    selector,
    { timeout: 15_000 },
  );
  return found.jsonValue();
};

export const newVirtualContext = async (
  browser: Browser,
  overrides: BrowserContextOptions = {},
) => {
  const context = await browser.newContext({
    ...DESKTOP_CONTEXT_OPTIONS,
    serviceWorkers: "block",
    storageState: "e2e/.auth/admin.json",
    ...overrides,
  });
  await interceptPicsum(context);
  return context;
};

interface VirtualFixtures {
  virtualContext: BrowserContext;
  virtualPage: Page;
}

export const test = base.extend<VirtualFixtures>({
  virtualContext: async ({ browser }, use) => {
    const context = await newVirtualContext(browser);
    await use(context);
    await context.close();
  },
  virtualPage: async ({ virtualContext }, use) => {
    const page = await virtualContext.newPage();
    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await use(page);
  },
});

export { expect };
