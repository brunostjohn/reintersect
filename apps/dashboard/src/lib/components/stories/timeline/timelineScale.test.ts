import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  clampDomain,
  clampSpan,
  createTimelineScale,
  domainAt,
  domainRatio,
  domainSpan,
  MAX_ZOOM_SPAN_DAYS,
  MIN_ZOOM_SPAN_DAYS,
  momentsWindow,
  panDomain,
  presetFor,
  presetInward,
  presetOutward,
  TIMELINE_DAY_MS,
  TODAY_RATIO,
  ZOOM_LEVELS,
  ZOOM_SPAN_DAYS,
  zoomDomain,
  zoomSpan,
} from "./timelineScale";

const NOW = new Date(2026, 9, 24, 12).getTime();

const WIDE = 960;

const days = (count: number) => count * TIMELINE_DAY_MS;

describe("zoom presets", () => {
  it("orders the presets from the closest to the widest view", () => {
    expect(ZOOM_LEVELS).toEqual(["twoWeeks", "month", "quarter", "year"]);
    expect(zoomSpan("twoWeeks")).toBe(days(14));
    expect(zoomSpan("year")).toBe(days(365));
  });

  it("keeps every preset inside the free zoom limits", () => {
    for (const zoom of ZOOM_LEVELS) {
      expect(ZOOM_SPAN_DAYS[zoom]).toBeGreaterThanOrEqual(MIN_ZOOM_SPAN_DAYS);
      expect(ZOOM_SPAN_DAYS[zoom]).toBeLessThanOrEqual(MAX_ZOOM_SPAN_DAYS);
    }
  });

  it("matches a preset within one percent and nothing in between", () => {
    expect(presetFor(zoomSpan("month"))).toEqual(Option.some("month"));
    expect(presetFor(zoomSpan("quarter") * 1.009)).toEqual(Option.some("quarter"));
    expect(presetFor(zoomSpan("quarter") * 0.991)).toEqual(Option.some("quarter"));
    expect(presetFor(zoomSpan("month") * 1.02)).toEqual(Option.none());
    expect(presetFor(days(55))).toEqual(Option.none());
  });

  it("steps to the next preset in or out from a preset", () => {
    expect(presetInward(zoomSpan("quarter"))).toEqual(Option.some("month"));
    expect(presetOutward(zoomSpan("quarter"))).toEqual(Option.some("year"));
  });

  it("steps from a custom span to the nearest preset in that direction", () => {
    expect(presetInward(days(55))).toEqual(Option.some("month"));
    expect(presetOutward(days(55))).toEqual(Option.some("quarter"));
    expect(presetOutward(days(20))).toEqual(Option.some("month"));
    expect(presetInward(days(20))).toEqual(Option.some("twoWeeks"));
  });

  it("treats a span a hair off a preset as that preset when stepping", () => {
    expect(presetInward(zoomSpan("month") * 1.005)).toEqual(Option.some("twoWeeks"));
    expect(presetOutward(zoomSpan("month") * 0.995)).toEqual(Option.some("quarter"));
  });

  it("stays put past either end", () => {
    expect(presetInward(zoomSpan("twoWeeks"))).toEqual(Option.none());
    expect(presetInward(days(MIN_ZOOM_SPAN_DAYS))).toEqual(Option.none());
    expect(presetOutward(zoomSpan("year"))).toEqual(Option.none());
    expect(presetOutward(days(MAX_ZOOM_SPAN_DAYS))).toEqual(Option.none());
    expect(presetInward(days(MAX_ZOOM_SPAN_DAYS))).toEqual(Option.some("year"));
  });
});

describe("clampSpan", () => {
  it("holds a span between five days and two years", () => {
    expect(clampSpan(days(1))).toBe(days(MIN_ZOOM_SPAN_DAYS));
    expect(clampSpan(days(5000))).toBe(days(MAX_ZOOM_SPAN_DAYS));
    expect(clampSpan(days(55))).toBe(days(55));
  });
});

describe("domains", () => {
  it("places the anchor time at the given ratio of one span", () => {
    const domain = domainAt({ span: zoomSpan("month"), at: NOW, ratio: TODAY_RATIO });

    expect(domainSpan(domain)).toBe(zoomSpan("month"));
    expect(domainRatio(domain, NOW)).toBeCloseTo(TODAY_RATIO);
  });

  it("stops panning once today reaches the middle of the view", () => {
    const span = zoomSpan("month");
    const clamped = clampDomain({ domain: { start: NOW, end: NOW + span }, now: NOW });

    expect(clamped.end).toBe(NOW + span / 2);
    expect(clamped.end - clamped.start).toBe(span);
  });

  it("stops panning five years back", () => {
    const span = zoomSpan("year");
    const far = NOW - 20 * 365 * TIMELINE_DAY_MS;
    const clamped = clampDomain({ domain: { start: far, end: far + span }, now: NOW });

    expect(clamped.start).toBe(NOW - 5 * 365 * TIMELINE_DAY_MS);
  });

  it("leaves a domain inside the limits untouched", () => {
    const domain = domainAt({ span: zoomSpan("quarter"), at: NOW, ratio: TODAY_RATIO });

    expect(clampDomain({ domain, now: NOW })).toEqual(domain);
  });

  it("pans by the time one pixel covers", () => {
    const domain = domainAt({ span: zoomSpan("twoWeeks"), at: NOW, ratio: 0.5 });
    const panned = panDomain({ domain, deltaPx: WIDE / 14, width: WIDE });

    expect(panned.start - domain.start).toBeCloseTo(TIMELINE_DAY_MS);
    expect(panDomain({ domain, deltaPx: 200, width: 0 })).toBe(domain);
  });
});

describe("zoomDomain", () => {
  const domain = domainAt({ span: zoomSpan("month"), at: NOW, ratio: 0.5 });

  it("scales the span by the ratio", () => {
    expect(domainSpan(zoomDomain({ domain, ratio: 0.5, anchor: 0.5 }))).toBeCloseTo(days(15));
    expect(domainSpan(zoomDomain({ domain, ratio: 1.5, anchor: 0.5 }))).toBeCloseTo(days(45));
  });

  it("keeps the date under the pointer where it was", () => {
    for (const anchor of [0, 0.2, 0.5, 0.9, 1]) {
      const at = domain.start + domainSpan(domain) * anchor;
      const zoomed = zoomDomain({ domain, ratio: 1.8, anchor });

      expect(domainRatio(zoomed, at)).toBeCloseTo(anchor, 9);
    }
  });

  it("keeps the pointer's date in place through a run of small pinch steps", () => {
    const anchor = 0.3;
    const at = domain.start + domainSpan(domain) * anchor;
    const pinched = [0.97, 0.95, 1.04, 0.9, 0.92].reduce(
      (current, ratio) => zoomDomain({ domain: current, ratio, anchor }),
      domain,
    );

    expect(domainRatio(pinched, at)).toBeCloseTo(anchor, 6);
    expect(presetFor(domainSpan(pinched))).toEqual(Option.none());
  });

  it("clamps the span at five days and two years without moving the anchor", () => {
    const anchor = 0.25;
    const at = domain.start + domainSpan(domain) * anchor;
    const closest = zoomDomain({ domain, ratio: 0.01, anchor });
    const widest = zoomDomain({ domain, ratio: 100, anchor });

    expect(domainSpan(closest)).toBeCloseTo(days(MIN_ZOOM_SPAN_DAYS));
    expect(domainSpan(widest)).toBeCloseTo(days(MAX_ZOOM_SPAN_DAYS));
    expect(domainRatio(closest, at)).toBeCloseTo(anchor, 9);
    expect(domainRatio(widest, at)).toBeCloseTo(anchor, 9);
  });
});

describe("createTimelineScale", () => {
  it("maps the domain onto the lane width", () => {
    const domain = domainAt({ span: zoomSpan("month"), at: NOW, ratio: 0.5 });
    const scale = createTimelineScale({ domain, width: WIDE });

    expect(scale(domain.start)).toBe(0);
    expect(scale(domain.end)).toBe(WIDE);
    expect(scale(NOW)).toBeCloseTo(WIDE / 2);
  });
});

describe("momentsWindow", () => {
  it("covers the view with a span of margin on both sides", () => {
    for (const span of [days(MIN_ZOOM_SPAN_DAYS), zoomSpan("month"), days(55), zoomSpan("year")]) {
      const domain = domainAt({ span, at: NOW, ratio: TODAY_RATIO });
      const range = momentsWindow(domain);

      expect(range.from).toBeLessThanOrEqual(domain.start - span);
      expect(range.to).toBeGreaterThanOrEqual(domain.end + span);
    }
  });

  it("keeps the same window while a pan stays inside one span", () => {
    const span = zoomSpan("quarter");
    const start = Math.floor(NOW / span) * span + TIMELINE_DAY_MS;
    const domain = { start, end: start + zoomSpan("month") };
    const panned = {
      start: domain.start + 3 * TIMELINE_DAY_MS,
      end: domain.end + 3 * TIMELINE_DAY_MS,
    };

    expect(momentsWindow(panned)).toEqual(momentsWindow(domain));
  });

  it("keeps the same window while a pinch stays between two presets", () => {
    const span = zoomSpan("quarter");
    const start = Math.floor(NOW / span) * span + TIMELINE_DAY_MS;

    expect(momentsWindow({ start, end: start + days(50) })).toEqual(
      momentsWindow({ start, end: start + zoomSpan("month") }),
    );
  });

  it("already holds the next zoom out's view, so stepping out keeps the moments on screen", () => {
    const domain = domainAt({ span: zoomSpan("month"), at: NOW, ratio: TODAY_RATIO });
    const outward = domainAt({ span: zoomSpan("quarter"), at: NOW, ratio: TODAY_RATIO });
    const range = momentsWindow(domain);

    expect(range.from).toBeLessThanOrEqual(outward.start);
    expect(range.to).toBeGreaterThanOrEqual(outward.end);
  });
});
