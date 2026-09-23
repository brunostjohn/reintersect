import type { Page } from "@playwright/test";
import { AGENT_KITCHEN_SINK_MANIFEST } from "@reintersect/database/agentFixtures";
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
const BACKWARD_STEPS = 20;
const STATIONARITY_TOLERANCE_PX = 48;
const SCROLLER_GUTTER_PX = 8;
const STABLE_FRAMES = 5;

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

/** Grows the newest rendered row the way a streamed code block or tool card does. */
const growTail = (page: Page, step: number, times: number) =>
  page.evaluate(
    async ({ px, count }) => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const rows = () => [...document.querySelectorAll("[data-virtual-sizer] [data-vrow-key]")];

      for (const _ of Array.from({ length: count }).keys()) {
        const content = rows().at(-1)?.firstElementChild as HTMLElement | undefined;
        if (!content) throw new Error("no rendered rows");

        const grown = Number.parseFloat(content.style.paddingBottom || "0") + px;
        content.style.paddingBottom = `${grown}px`;
        await wait(150);
      }
      await wait(900);
    },
    { px: step, count: times },
  );

const onscreenAnchor = (page: Page) =>
  page.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    if (!scroller) throw new Error("agent scroller missing");

    const bounds = scroller.getBoundingClientRect();
    const visible = [...document.querySelectorAll("[data-vrow-key]")].find((wrapper) => {
      const rect = wrapper.getBoundingClientRect();
      return rect.top >= bounds.top && rect.top < bounds.bottom;
    });
    if (!visible) throw new Error("no visible row");

    return {
      key: visible.getAttribute("data-vrow-key") ?? "",
      top: Math.round(visible.getBoundingClientRect().top),
    };
  }, SCROLLER);

const viewportAnchor = (page: Page) =>
  page.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    if (!scroller) throw new Error("agent scroller missing");

    const bounds = scroller.getBoundingClientRect();
    const middle = bounds.top + bounds.height / 2;
    const spanning = [...document.querySelectorAll("[data-vrow-key]")].find((wrapper) => {
      const rect = wrapper.getBoundingClientRect();
      return rect.top <= middle && rect.bottom > middle;
    });
    if (!spanning) throw new Error("no row spans the viewport midpoint");

    return {
      key: spanning.getAttribute("data-vrow-key") ?? "",
      top: Math.round(spanning.getBoundingClientRect().top),
    };
  }, SCROLLER);

const anchorTop = (page: Page, key: string) =>
  page.evaluate(
    (rowKey) =>
      Math.round(
        document.querySelector(`[data-vrow-key="${rowKey}"]`)?.getBoundingClientRect().top ??
          Number.NaN,
      ),
    key,
  );

const walkBackward = async (page: Page, steps: number) => {
  for (const step of Array.from({ length: steps }).keys()) {
    if ((await scrollTopOf(page)) < WHEEL_NOTCH_PX) break;

    const anchor = await viewportAnchor(page);
    await wheelUp(page, 1);
    await waitForStableScroll(page);
    const moved = (await anchorTop(page, anchor.key)) - anchor.top;

    expect(
      Math.abs(moved - WHEEL_NOTCH_PX),
      `step ${step}: row ${anchor.key} moved ${moved}px for a ${WHEEL_NOTCH_PX}px notch`,
    ).toBeLessThanOrEqual(STATIONARITY_TOLERANCE_PX);
  }
};

const rowPitchSample = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-virtual-sizer] [data-vrow-key]")]
      .filter((wrapper) => {
        const child = wrapper.firstElementChild;
        return (
          child !== null &&
          child.getAttribute("aria-hidden") !== "true" &&
          !child.hasAttribute("data-zero-virtual-placeholder")
        );
      })
      .map((wrapper) => ({
        key: wrapper.getAttribute("data-vrow-key") ?? "",
        pitch: Math.round(wrapper.getBoundingClientRect().height),
      }))
      .filter(({ key, pitch }) => key !== "" && pitch > 0),
  );

test.describe.configure({ mode: "serial" });

test("boots pinned to the newest message", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(80);
  await expectNoBoundary(virtualPage);
});

test("stays welded to the bottom while the newest row grows", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await growTail(virtualPage, 400, 5);

  expect(await bottomGap(virtualPage)).toBeLessThanOrEqual(80);
  await expectNoBoundary(virtualPage);
});

test("does not drag a reader parked in history when the tail grows", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  await wheelUp(virtualPage, 6);
  const anchor = await onscreenAnchor(virtualPage);

  await growTail(virtualPage, 400, 5);

  expect(Math.abs((await anchorTop(virtualPage, anchor.key)) - anchor.top)).toBeLessThanOrEqual(4);
  await expectNoBoundary(virtualPage);
});

test("pages backward through the transcript without losing the reader", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  const before = await scrollHeightOf(virtualPage);

  await walkBackward(virtualPage, BACKWARD_STEPS);
  await settleSurface(virtualPage);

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

    await walkBackward(page, BACKWARD_STEPS);
    await settleSurface(page);

    expect(await scrollHeightOf(page)).toBeGreaterThan(before);
    await expectNoBoundary(page);
  } finally {
    await context.close();
  }
});

test("lands an agent message permalink centred and ringed", async ({ virtualPage }) => {
  await virtualPage.goto(`${LOADTEST_AGENT_URL}#agent-ltheavya0008`, {
    waitUntil: "load",
  });
  await settleSurface(virtualPage);

  const target = virtualPage.locator("[data-permalink-target]");
  await expect(target).toHaveCount(1);
  await expect(target.locator("[data-permalink-ring]")).toHaveCount(1);

  const landing = await virtualPage.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    const row = document.querySelector("[data-permalink-target]");
    if (!(scroller && row)) throw new Error("permalink target missing");

    const scrollerRect = scroller.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    return {
      centerRatio: (rowRect.top + rowRect.height / 2 - scrollerRect.top) / scrollerRect.height,
      topRatio: (rowRect.top - scrollerRect.top) / scrollerRect.height,
      tallerThanViewport: rowRect.height > scrollerRect.height,
    };
  }, SCROLLER);

  if (landing.tallerThanViewport) {
    expect(landing.topRatio).toBeGreaterThanOrEqual(0);
    expect(landing.topRatio).toBeLessThan(0.12);
  } else {
    expect(landing.centerRatio).toBeGreaterThan(0.12);
    expect(landing.centerRatio).toBeLessThan(0.88);
  }
  await expectNoBoundary(virtualPage);
});

test("keeps the measured row-pitch distribution instead of a flat one", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  const pitchByRow = new Map<string, number>();
  const absorbSample = async () => {
    for (const { key, pitch } of await rowPitchSample(virtualPage)) pitchByRow.set(key, pitch);
  };

  await absorbSample();
  for (const _ of Array.from({ length: 6 }).keys()) {
    await wheelUp(virtualPage, 4);
    await absorbSample();
  }
  await settleSurface(virtualPage);
  await absorbSample();

  const pitches = [...pitchByRow.values()].sort((a, b) => a - b);
  const at = (fraction: number) => pitches[Math.floor(pitches.length * fraction)] ?? 0;

  expect(pitches.length).toBeGreaterThan(16);
  expect(new Set(pitches).size).toBeGreaterThan(12);
  expect(Math.abs(at(0.1) - 150)).toBeLessThanOrEqual(90);
  expect(Math.abs(at(0.5) - 480)).toBeLessThanOrEqual(280);
  expect(at(0.9)).toBeGreaterThan(at(0.5) * 1.4);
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

    await expect(virtualPage.locator("[data-permalink-target]")).toHaveCount(1);
    await expectNoBoundary(virtualPage);
  });
}
