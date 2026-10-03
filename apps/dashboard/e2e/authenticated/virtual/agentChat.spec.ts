import type { Page } from "@playwright/test";
import { AGENT_KITCHEN_SINK_MANIFEST } from "@reintersect/database/agentFixtures";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  AGENT_KITCHEN_SINK_URL,
  expect,
  expectNoBoundary,
  LOADTEST_AGENT_URL,
  newVirtualContext,
  settleSurface,
  test,
  waitForPermalinkLanding,
} from "$e2e/fixtures/virtualLists";

const SCROLLER = '[role="log"]';
const WHEEL_NOTCH_PX = 600;
const MAX_BACKWARD_STEPS = 64;
const WALK_START_PX = 14_000;
const TRAVEL_BURST_NOTCHES = 10;
const STEPS_AFTER_PREPEND = 3;
const PARK_NOTCHES = 2;
const STATIONARITY_TOLERANCE_PX = 48;
const SCROLLER_GUTTER_PX = 8;
const STABLE_FRAMES = 5;
const TURN_HEAD_PX = 8;
const PITCH_TOLERANCE_PX = 1;
const RING_TOLERANCE_PX = 2;
const PERMALINK_MESSAGE_ID = "ltheavya0008";
const FOOTER_KEY_SUFFIX = `:${TRANSCRIPT_FOOTER_ANCHOR}`;

type RowKind = "user" | "turnHead" | "segment" | "footer" | "edge";

interface RowPitch {
  key: string;
  kind: RowKind;
  height: number;
  pitch: number | null;
}

const bottomGap = (page: Page) =>
  page.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    if (!scroller) throw new Error("agent scroller missing");
    return Math.round(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight);
  }, SCROLLER);

/**
 * Only a real gesture releases the end-follow pin, so every scroll here goes through the mouse.
 * A programmatic `scrollTop` write is indistinguishable from the list's own compensation and the
 * surface will correctly pin back to the end.
 */
const wheelUp = async (page: Page, notches: number) => {
  const scroller = page.locator(SCROLLER);
  const box = await scroller.boundingBox();
  if (box === null) throw new Error("agent scroller has no box");

  await scroller.hover({ position: { x: SCROLLER_GUTTER_PX, y: box.height / 2 } });
  for (const _ of Array.from({ length: notches }).keys()) {
    await page.mouse.wheel(0, -WHEEL_NOTCH_PX);
  }
  await page.waitForTimeout(700);
};

const waitForStableScroll = (page: Page) =>
  page.waitForFunction(
    ({ selector, frames }) =>
      new Promise<boolean>((resolve) => {
        const scroller = document.querySelector(selector);
        if (!scroller) throw new Error("agent scroller missing");

        const state = { last: "", stable: 0 };
        const tick = () => {
          const current = `${scroller.scrollTop}|${scroller.scrollHeight}`;
          state.stable = current === state.last ? state.stable + 1 : 0;
          state.last = current;
          if (state.stable >= frames) {
            resolve(true);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { selector: SCROLLER, frames: STABLE_FRAMES },
  );

const scrollTopOf = (page: Page) =>
  page.evaluate((selector) => document.querySelector(selector)?.scrollTop ?? 0, SCROLLER);

const scrollHeightOf = (page: Page) =>
  page.evaluate((selector) => document.querySelector(selector)?.scrollHeight ?? 0, SCROLLER);

const newestRowKey = (page: Page) =>
  page.evaluate((selector) => {
    const [newest] = [...document.querySelectorAll(`${selector} [data-vrow-key]`)].sort(
      (a, b) =>
        Number(b.getAttribute("data-vrow-index")) - Number(a.getAttribute("data-vrow-index")),
    );
    if (!newest) throw new Error("no rendered rows");

    return newest.getAttribute("data-vrow-key") ?? "";
  }, SCROLLER);

const rowPlacement = (page: Page, key: string) =>
  page.evaluate(
    ({ selector, rowKey }) => {
      const scroller = document.querySelector(selector);
      if (!scroller) throw new Error("agent scroller missing");

      const row = document.querySelector(`[data-vrow-key="${rowKey}"]`);
      if (!row) return "unrendered";

      return row.getBoundingClientRect().top >= scroller.getBoundingClientRect().bottom
        ? "belowViewport"
        : "inViewport";
    },
    { selector: SCROLLER, rowKey: key },
  );

interface GrowRowOptions {
  key: string;
  px: number;
  times: number;
}

const growRow = (page: Page, { key, px, times }: GrowRowOptions) =>
  page.evaluate(
    async ({ rowKey, step, count }) => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      for (const _ of Array.from({ length: count }).keys()) {
        const content = document.querySelector(`[data-vrow-key="${rowKey}"]`)?.firstElementChild;
        if (!(content instanceof HTMLElement)) throw new Error(`row ${rowKey} is not rendered`);

        const grown = Number.parseFloat(content.style.paddingBottom || "0") + step;
        content.style.paddingBottom = `${grown}px`;
        await wait(150);
      }
      await wait(900);
    },
    { rowKey: key, step: px, count: times },
  );

const readViewport = (page: Page, trackedKey: string | null) =>
  page.evaluate(
    ({ selector, key }) => {
      const scroller = document.querySelector(selector);
      if (!scroller) throw new Error("agent scroller missing");

      const bounds = scroller.getBoundingClientRect();
      const middle = bounds.top + bounds.height / 2;
      const place = (wrapper: Element | null) => ({
        top: Math.round(wrapper?.getBoundingClientRect().top ?? Number.NaN),
        index: Number(wrapper?.getAttribute("data-vrow-index") ?? Number.NaN),
      });
      const spanning = [...scroller.querySelectorAll("[data-vrow-key]")].find((wrapper) => {
        const rect = wrapper.getBoundingClientRect();
        return rect.top <= middle && rect.bottom > middle;
      });
      if (!spanning) throw new Error("no row spans the viewport midpoint");

      return {
        anchor: { key: spanning.getAttribute("data-vrow-key") ?? "", ...place(spanning) },
        tracked: place(key === null ? null : document.querySelector(`[data-vrow-key="${key}"]`)),
      };
    },
    { selector: SCROLLER, key: trackedKey },
  );

const travelTowardStart = async (page: Page) => {
  const scroller = page.locator(SCROLLER);
  const box = await scroller.boundingBox();
  if (box === null) throw new Error("agent scroller has no box");

  await scroller.hover({ position: { x: SCROLLER_GUTTER_PX, y: box.height / 2 } });
  for (;;) {
    const remaining = (await scrollTopOf(page)) - WALK_START_PX;
    if (remaining <= 0) return;

    const notches = Math.min(TRAVEL_BURST_NOTCHES, Math.ceil(remaining / WHEEL_NOTCH_PX));
    for (const _ of Array.from({ length: notches }).keys()) {
      await page.mouse.wheel(0, -WHEEL_NOTCH_PX);
    }
    await waitForStableScroll(page);
  }
};

const walkBackwardUntilPaged = async (page: Page) => {
  await travelTowardStart(page);
  const { anchor } = await readViewport(page, null);
  const walk = { anchor, prependedRows: 0, stepsAfterPrepend: 0 };

  for (const step of Array.from({ length: MAX_BACKWARD_STEPS }).keys()) {
    if (walk.stepsAfterPrepend >= STEPS_AFTER_PREPEND) break;
    if ((await scrollTopOf(page)) < WHEEL_NOTCH_PX) break;

    await wheelUp(page, 1);
    await waitForStableScroll(page);
    const reading = await readViewport(page, walk.anchor.key);
    const moved = reading.tracked.top - walk.anchor.top;

    expect(
      Math.abs(moved - WHEEL_NOTCH_PX),
      `step ${step}: row ${walk.anchor.key} moved ${moved}px for a ${WHEEL_NOTCH_PX}px notch`,
    ).toBeLessThanOrEqual(STATIONARITY_TOLERANCE_PX);

    if (walk.prependedRows > 0) walk.stepsAfterPrepend += 1;
    walk.prependedRows += reading.tracked.index - walk.anchor.index;
    walk.anchor = reading.anchor;
  }

  return walk;
};

const rowPitchSample = (page: Page) =>
  page.evaluate(
    ({ selector, footerSuffix }) => {
      const rows = [...document.querySelectorAll(`${selector} [data-vrow-key]`)]
        .map((wrapper) => ({
          key: wrapper.getAttribute("data-vrow-key") ?? "",
          index: Number(wrapper.getAttribute("data-vrow-index")),
          rect: wrapper.getBoundingClientRect(),
        }))
        .sort((a, b) => a.index - b.index);
      const byIndex = new Map(rows.map((row) => [row.index, row]));
      const kindOf = (key: string, nextKey: string | undefined): RowKind => {
        if (key.endsWith(footerSuffix)) return "footer";
        if (key.includes(":")) return "segment";
        if (nextKey === undefined) return "edge";
        if (nextKey.startsWith(`${key}:`)) return "turnHead";

        return "user";
      };

      return rows.map(({ key, index, rect }) => {
        const next = byIndex.get(index + 1);

        return {
          key,
          kind: kindOf(key, next?.key),
          height: Math.round(rect.height),
          pitch: next === undefined ? null : Math.round(next.rect.top - rect.top),
        };
      });
    },
    { selector: SCROLLER, footerSuffix: FOOTER_KEY_SUFFIX },
  );

const permalinkTurnGeometry = (page: Page) =>
  page.evaluate(
    ({ selector, head, footer, tolerance }) => {
      const scroller = document.querySelector(selector);
      const headRow = document.querySelector(`[data-vrow-key="${head}"]`);
      const footerRow = document.querySelector(`[data-vrow-key="${footer}"]`);
      const ring = headRow?.querySelector("[data-permalink-ring]");
      if (!(scroller && headRow && footerRow && ring)) return null;

      const scrollerRect = scroller.getBoundingClientRect();
      const ringRect = ring.getBoundingClientRect();
      const outsideRing = [
        ...document.querySelectorAll(`[data-vrow-key="${head}"], [data-vrow-key^="${head}:"]`),
      ]
        .filter((wrapper) => {
          const rect = wrapper.getBoundingClientRect();
          return rect.top < ringRect.top - tolerance || rect.bottom > ringRect.bottom + tolerance;
        })
        .map((wrapper) => wrapper.getAttribute("data-vrow-key") ?? "");

      return {
        headTopGap: Math.round(ringRect.top - headRow.getBoundingClientRect().top),
        footerBottomGap: Math.round(ringRect.bottom - footerRow.getBoundingClientRect().bottom),
        outsideRing,
        centerRatio: (ringRect.top + ringRect.height / 2 - scrollerRect.top) / scrollerRect.height,
        topRatio: (ringRect.top - scrollerRect.top) / scrollerRect.height,
        tallerThanViewport: ringRect.height > scrollerRect.height,
      };
    },
    {
      selector: SCROLLER,
      head: PERMALINK_MESSAGE_ID,
      footer: transcriptSegmentKey(PERMALINK_MESSAGE_ID, TRANSCRIPT_FOOTER_ANCHOR),
      tolerance: RING_TOLERANCE_PX,
    },
  );

test("boots pinned to the newest message", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(80);
  await expectNoBoundary(virtualPage);
});

test("stays welded to the bottom while the newest row grows", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  const tailKey = await newestRowKey(virtualPage);

  expect(tailKey).toMatch(new RegExp(`${FOOTER_KEY_SUFFIX}$`));

  await growRow(virtualPage, { key: tailKey, px: 400, times: 5 });

  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(80);
  await expectNoBoundary(virtualPage);
});

test("does not drag a reader parked in history when the tail grows", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  const tailKey = await newestRowKey(virtualPage);

  await wheelUp(virtualPage, PARK_NOTCHES);
  await waitForStableScroll(virtualPage);
  const { anchor } = await readViewport(virtualPage, null);

  expect(await rowPlacement(virtualPage, tailKey)).toBe("belowViewport");

  await growRow(virtualPage, { key: tailKey, px: 400, times: 5 });
  const { tracked } = await readViewport(virtualPage, anchor.key);

  expect(Math.abs(tracked.top - anchor.top)).toBeLessThanOrEqual(4);
  expect(await rowPlacement(virtualPage, tailKey)).toBe("belowViewport");
  await expectNoBoundary(virtualPage);
});

test("pages backward through the transcript without losing the reader", async ({ virtualPage }) => {
  test.setTimeout(120_000);
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  const before = await scrollHeightOf(virtualPage);

  const walk = await walkBackwardUntilPaged(virtualPage);
  await settleSurface(virtualPage);

  expect(walk.prependedRows, "no backward page landed during the walk").toBeGreaterThan(0);
  expect(walk.stepsAfterPrepend).toBe(STEPS_AFTER_PREPEND);
  expect(await scrollHeightOf(virtualPage)).toBeGreaterThan(before);
  await expectNoBoundary(virtualPage);
});

test("pages backward on a phone viewport without losing the reader", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await newVirtualContext(browser, PHONE_CONTEXT_OPTIONS);
  const page = await context.newPage();

  try {
    await page.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
    await settleSurface(page);
    const before = await scrollHeightOf(page);

    const walk = await walkBackwardUntilPaged(page);
    await settleSurface(page);

    expect(walk.prependedRows, "no backward page landed during the walk").toBeGreaterThan(0);
    expect(walk.stepsAfterPrepend).toBe(STEPS_AFTER_PREPEND);
    expect(await scrollHeightOf(page)).toBeGreaterThan(before);
    await expectNoBoundary(page);
  } finally {
    await context.close();
  }
});

test("lands an agent message permalink centred and ringed", async ({ virtualPage }) => {
  await virtualPage.goto(`${LOADTEST_AGENT_URL}#agent-${PERMALINK_MESSAGE_ID}`, {
    waitUntil: "load",
  });
  await settleSurface(virtualPage);

  const target = virtualPage.locator("[data-permalink-target]");
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute("data-vrow-key", PERMALINK_MESSAGE_ID);
  await expect(target.locator("[data-permalink-ring]")).toHaveCount(1);

  await expect(async () => {
    const turn = await permalinkTurnGeometry(virtualPage);
    if (turn === null) throw new Error("permalinked turn head, footer or ring is not rendered");

    expect(Math.abs(turn.headTopGap)).toBeLessThanOrEqual(RING_TOLERANCE_PX);
    expect(Math.abs(turn.footerBottomGap)).toBeLessThanOrEqual(RING_TOLERANCE_PX);
    expect(turn.outsideRing).toEqual([]);

    if (turn.tallerThanViewport) {
      expect(turn.topRatio).toBeGreaterThanOrEqual(0);
      expect(turn.topRatio).toBeLessThan(0.12);
    } else {
      expect(turn.centerRatio).toBeGreaterThan(0.12);
      expect(turn.centerRatio).toBeLessThan(0.88);
    }
  }).toPass({ timeout: 10_000 });
  await expectNoBoundary(virtualPage);
});

test("measures every row kind at its own content height", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  const rowsByKey = new Map<string, RowPitch>();
  const absorbSample = async () => {
    await waitForStableScroll(virtualPage);
    await expect(async () => {
      const sample = await rowPitchSample(virtualPage);
      const misplaced = sample.filter(
        ({ height, pitch }) => pitch !== null && Math.abs(pitch - height) > PITCH_TOLERANCE_PX,
      );

      expect(misplaced, "rows spaced by something other than their own height").toEqual([]);
      for (const row of sample) rowsByKey.set(row.key, row);
    }).toPass({ timeout: 5000 });
  };

  await absorbSample();
  for (const _ of Array.from({ length: 6 }).keys()) {
    await wheelUp(virtualPage, 4);
    await absorbSample();
  }

  const rows = [...rowsByKey.values()];
  const ofKind = (kind: RowKind) => rows.filter((row) => row.kind === kind);
  const heightsOf = (kind: RowKind) => new Set(ofKind(kind).map(({ height }) => height));

  expect(
    rows.filter(({ height }) => height === 0),
    "rows measured at 0px",
  ).toEqual([]);
  expect(ofKind("turnHead").length).toBeGreaterThan(3);
  expect([...heightsOf("turnHead")]).toEqual([TURN_HEAD_PX]);
  expect(ofKind("footer").length).toBeGreaterThan(3);
  expect(heightsOf("user").size).toBeGreaterThan(2);
  expect(heightsOf("segment").size).toBeGreaterThan(4);
  await expectNoBoundary(virtualPage);
});

const KITCHEN_SINK_SAMPLE = AGENT_KITCHEN_SINK_MANIFEST.filter(
  ({ role }) => role === "assistant",
).filter((_variant, index) => index % 9 === 0);

for (const { id, name } of KITCHEN_SINK_SAMPLE) {
  test(`lands the ${name} kitchen-sink permalink`, async ({ virtualPage }) => {
    await virtualPage.goto(`${AGENT_KITCHEN_SINK_URL}#agent-${id}`, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await waitForPermalinkLanding(virtualPage);

    const target = virtualPage.locator("[data-permalink-target]");
    await expect(target).toHaveCount(1);
    await expect(target).toHaveAttribute("data-vrow-key", id);
    await expectNoBoundary(virtualPage);
  });
}
