import { CIRCLE_FEED_MOBILE_PAGE_SIZE, CIRCLE_FEED_PAGE_SIZE } from "@reintersect/zero";
import { describe, expect, test } from "vitest";
import {
  LOOKAHEAD_FLOOR_PX,
  LOOKAHEAD_VIEWPORTS,
  lookaheadPx,
  PAGE_LOOKAHEAD_FRACTION,
} from "./lookahead";

const SURFACES = [
  { name: "feed", pageSize: 50, itemSize: 340, measuredMean: 346.86, viewportHeight: 900 },
  { name: "thread", pageSize: 50, itemSize: 200, measuredMean: 234.14, viewportHeight: 900 },
  { name: "dm", pageSize: 100, itemSize: 96, measuredMean: 143.6, viewportHeight: 680 },
  { name: "notifications", pageSize: 100, itemSize: 72, measuredMean: 65.92, viewportHeight: 900 },
  { name: "agent", pageSize: 200, itemSize: 40, measuredMean: 64, viewportHeight: 850 },
] as const;

type Surface = (typeof SURFACES)[number];

const AGENT_LOOKAHEAD_VIEWPORTS = 4;

const inputsFor = (surface: Surface, mean: number) => ({
  viewportHeight: surface.viewportHeight,
  pageContentPx: surface.pageSize * mean,
  pageEstimatePx: surface.pageSize * surface.itemSize,
});

const measuredInputs = (surface: Surface) => inputsFor(surface, surface.measuredMean);

describe("lookaheadPx", () => {
  test.each([
    { pageSize: CIRCLE_FEED_MOBILE_PAGE_SIZE, viewportHeight: 844 },
    { pageSize: CIRCLE_FEED_PAGE_SIZE, viewportHeight: 900 },
  ])(
    "keeps a $pageSize-row circle page ahead of the paging threshold",
    ({ pageSize, viewportHeight }) => {
      const pageEstimatePx = pageSize * 340;

      for (const mean of [144, 340, 640, 1200]) {
        for (const chasing of [false, true]) {
          expect(
            lookaheadPx({
              viewportHeight,
              pageContentPx: pageSize * mean,
              pageEstimatePx,
              chasing,
            }),
          ).toBeLessThan(pageEstimatePx);
        }
      }
    },
  );

  test("never asks for more runway than a landed page buys back", () => {
    for (const surface of SURFACES) {
      for (const mean of [4, 16, 48, 72, 96, 144, 208, 352, 640, 1200]) {
        const inputs = inputsFor(surface, mean);

        expect(lookaheadPx({ ...inputs, chasing: true })).toBeLessThan(inputs.pageEstimatePx);
        expect(lookaheadPx({ ...inputs, chasing: false })).toBeLessThan(inputs.pageEstimatePx);
      }
    }
  });

  test("holds the line when measured rows run taller than the estimate", () => {
    const notifications = { viewportHeight: 900, pageContentPx: 9600, pageEstimatePx: 7200 };

    expect(lookaheadPx({ ...notifications, chasing: true })).toBeLessThan(
      notifications.pageEstimatePx,
    );
  });

  test("gives every measured surface a comparable chased runway", () => {
    const chased = SURFACES.map((surface) =>
      lookaheadPx({ ...measuredInputs(surface), chasing: true }),
    );

    expect(Math.min(...chased)).toBeGreaterThan(5000);
    expect(Math.max(...chased) / Math.min(...chased)).toBeLessThan(2);
  });

  test("lifts a dense page above its own fraction", () => {
    const [, , , notifications] = SURFACES;
    const inputs = measuredInputs(notifications);

    expect(lookaheadPx({ ...inputs, chasing: true })).toBeGreaterThan(
      PAGE_LOOKAHEAD_FRACTION * inputs.pageContentPx,
    );
  });

  test("lets a tall page ask for more than the absolute floor", () => {
    const inputs = measuredInputs(SURFACES[0]);

    expect(lookaheadPx({ ...inputs, chasing: true })).toBe(
      PAGE_LOOKAHEAD_FRACTION * inputs.pageContentPx,
    );
  });

  test("ignores the page entirely while the reader has not turned towards the edge", () => {
    for (const surface of SURFACES) {
      expect(lookaheadPx({ ...measuredInputs(surface), chasing: false })).toBe(
        Math.max(LOOKAHEAD_VIEWPORTS * surface.viewportHeight, LOOKAHEAD_FLOOR_PX),
      );
    }
  });

  test("lets a list ask for more viewports of runway while staying under a landed page", () => {
    const [, , , , agent] = SURFACES;
    const inputs = { ...measuredInputs(agent), viewports: AGENT_LOOKAHEAD_VIEWPORTS };

    expect(lookaheadPx({ ...inputs, chasing: false })).toBe(
      AGENT_LOOKAHEAD_VIEWPORTS * agent.viewportHeight,
    );
    expect(lookaheadPx({ ...inputs, chasing: true })).toBeLessThan(inputs.pageEstimatePx);
  });

  test("caps a raised viewport multiple on a tall screen", () => {
    const [, , , , agent] = SURFACES;
    const inputs = {
      ...measuredInputs(agent),
      viewportHeight: 2400,
      viewports: AGENT_LOOKAHEAD_VIEWPORTS,
    };

    expect(lookaheadPx({ ...inputs, chasing: false })).toBeLessThan(inputs.pageEstimatePx);
    expect(lookaheadPx({ ...inputs, chasing: true })).toBeLessThan(inputs.pageEstimatePx);
  });

  test("holds the floor for a short pane", () => {
    const [, , dm] = SURFACES;

    expect(
      lookaheadPx({ ...inputsFor(dm, dm.measuredMean), viewportHeight: 320, chasing: false }),
    ).toBe(LOOKAHEAD_FLOOR_PX);
  });
});
