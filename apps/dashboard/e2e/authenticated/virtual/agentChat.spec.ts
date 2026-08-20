import type { Page } from "@playwright/test";
import { AGENT_KITCHEN_SINK_MANIFEST } from "@reintersect/database/agentFixtures";
import {
  AGENT_KITCHEN_SINK_URL,
  expect,
  expectNoBoundary,
  LOADTEST_AGENT_URL,
  settleSurface,
  test,
  waitForPermalinkLanding,
} from "$e2e/fixtures/virtualLists";

const SCROLLER = '[role="log"]';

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
  await page.locator(SCROLLER).hover();
  for (const _ of Array.from({ length: notches }).keys()) {
    await page.mouse.wheel(0, -600);
  }
  await page.waitForTimeout(700);
};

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

const anchorTop = (page: Page, key: string) =>
  page.evaluate(
    (rowKey) =>
      Math.round(
        document.querySelector(`[data-vrow-key="${rowKey}"]`)?.getBoundingClientRect().top ??
          Number.NaN,
      ),
    key,
  );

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

test("pages backward through the transcript", async ({ virtualPage }) => {
  await virtualPage.goto(LOADTEST_AGENT_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  const before = await virtualPage.evaluate(
    (selector) => document.querySelector(selector)?.scrollHeight ?? 0,
    SCROLLER,
  );

  for (const _ of Array.from({ length: 8 }).keys()) {
    await wheelUp(virtualPage, 4);
  }
  await settleSurface(virtualPage);

  const after = await virtualPage.evaluate(
    (selector) => document.querySelector(selector)?.scrollHeight ?? 0,
    SCROLLER,
  );

  expect(after).toBeGreaterThan(before);
  await expectNoBoundary(virtualPage);
});

test("lands an agent message permalink centred and ringed", async ({ virtualPage }) => {
  await virtualPage.goto(`${LOADTEST_AGENT_URL}#agent-ltheavya0008`, {
    waitUntil: "load",
  });
  await settleSurface(virtualPage);

  const target = virtualPage.locator("[data-permalink-target]");
  await expect(target).toHaveCount(1);
  await expect(target.locator("[data-permalink-ring]")).toHaveCount(1);

  const centerRatio = await virtualPage.evaluate((selector) => {
    const scroller = document.querySelector(selector);
    const row = document.querySelector("[data-permalink-target]");
    if (!(scroller && row)) throw new Error("permalink target missing");

    const scrollerRect = scroller.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    return (rowRect.top + rowRect.height / 2 - scrollerRect.top) / scrollerRect.height;
  }, SCROLLER);

  expect(centerRatio).toBeGreaterThan(0.12);
  expect(centerRatio).toBeLessThan(0.88);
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
