import type { TimelineZoomLevel } from "./timelineScale";
import type { TimelineTick } from "./timelineTicks";
import { describe, expect, it } from "vitest";
import {
  createTimelineScale,
  domainAt,
  MAX_ZOOM_SPAN_DAYS,
  MIN_ZOOM_SPAN_DAYS,
  panDomain,
  TIMELINE_DAY_MS,
  TODAY_RATIO,
  ZOOM_LEVELS,
  zoomSpan,
} from "./timelineScale";
import { gridLinesFor, ticksFor } from "./timelineTicks";

const NOW = new Date(2026, 9, 24, 12).getTime();

const WIDE = 960;

const LANE_WIDTHS = [800, 960, 1152, 1400] as const;

const MIN_LABEL_GAP_PX = 24;

const DAY_NUMBER = new Intl.DateTimeFormat(undefined, { day: "numeric" });

const MONTH_LABEL = new Intl.DateTimeFormat(undefined, { month: "short" });

const YEAR = new Intl.DateTimeFormat(undefined, { year: "numeric" });

const days = (count: number) => count * TIMELINE_DAY_MS;

const labeledDates = (ticks: ReadonlyArray<TimelineTick>) =>
  ticks.filter((tick) => tick.label !== undefined).map((tick) => new Date(tick.at));

const minorDates = (ticks: ReadonlyArray<TimelineTick>) =>
  ticks.filter((tick) => tick.label === undefined).map((tick) => new Date(tick.at));

const scaleOver = (span: number, width = WIDE) =>
  createTimelineScale({ domain: domainAt({ span, at: NOW, ratio: TODAY_RATIO }), width });

const scaleFor = (zoom: TimelineZoomLevel, width = WIDE) => scaleOver(zoomSpan(zoom), width);

describe("ticksFor at the presets", () => {
  it("labels each day with its number at two weeks", () => {
    const domain = domainAt({
      span: zoomSpan("twoWeeks"),
      at: new Date(2026, 10, 3).getTime(),
      ratio: 0.5,
    });
    const { ticks } = ticksFor(createTimelineScale({ domain, width: WIDE }));
    const labeled = labeledDates(ticks);

    expect(labeled.length).toBeGreaterThanOrEqual(13);
    expect(labeled.every((day) => day.getHours() === 0 && day.getMinutes() === 0)).toBe(true);
    expect(ticks.every((tick) => tick.label === DAY_NUMBER.format(tick.at))).toBe(true);
  });

  it("labels Mondays with their day at a month and marks the days between", () => {
    const { ticks } = ticksFor(scaleFor("month"));

    expect(labeledDates(ticks).every((day) => day.getDay() === 1)).toBe(true);
    expect(minorDates(ticks).length).toBeGreaterThan(labeledDates(ticks).length);
  });

  it("labels Mondays at a quarter and month starts at a year", () => {
    const { ticks: quarter } = ticksFor(scaleFor("quarter"));
    const { ticks: year } = ticksFor(scaleFor("year"));

    expect(labeledDates(quarter).every((day) => day.getDay() === 1)).toBe(true);
    expect(minorDates(quarter)).toEqual([]);
    expect(labeledDates(year).every((day) => day.getDate() === 1)).toBe(true);
    expect(
      year.every((tick) => tick.label === undefined || tick.label === MONTH_LABEL.format(tick.at)),
    ).toBe(true);
  });

  it("draws each preset the same way on lanes from 800 to 1,400px", () => {
    for (const width of LANE_WIDTHS) {
      const { ticks: twoWeeks } = ticksFor(scaleFor("twoWeeks", width));
      const { ticks: month } = ticksFor(scaleFor("month", width));
      const { ticks: quarter, periods: quarterPeriods } = ticksFor(scaleFor("quarter", width));
      const { ticks: year, periods: yearPeriods } = ticksFor(scaleFor("year", width));

      expect(minorDates(twoWeeks)).toEqual([]);
      expect(labeledDates(month).every((day) => day.getDay() === 1)).toBe(true);
      expect(minorDates(month).length).toBeGreaterThan(0);
      expect(labeledDates(quarter).every((day) => day.getDay() === 1)).toBe(true);
      expect(minorDates(quarter)).toEqual([]);
      expect(quarterPeriods.every((period) => new Date(period.at).getDate() === 1)).toBe(true);
      expect(labeledDates(year).every((day) => day.getDate() === 1)).toBe(true);
      expect(yearPeriods.every((period) => period.label === YEAR.format(period.at))).toBe(true);
    }
  });

  it("returns sorted, unique ticks inside the lane at every zoom", () => {
    for (const zoom of ZOOM_LEVELS) {
      const { ticks } = ticksFor(scaleFor(zoom));
      const times = ticks.map((tick) => tick.at);

      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(new Set(times).size).toBe(times.length);
      expect(ticks.every((tick) => tick.x >= 0 && tick.x <= WIDE)).toBe(true);
    }
  });

  it("names the month above the days, starting with the one the view opens in", () => {
    const { periods } = ticksFor(scaleFor("twoWeeks"));
    const [opening, ...rest] = periods;
    const monthYear = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

    expect(opening.x).toBeLessThanOrEqual(0);
    expect(opening.x + opening.span).toBeGreaterThan(0);
    expect(opening.label).toBe(monthYear.format(opening.at));
    expect(rest.every((period) => new Date(period.at).getDate() === 1)).toBe(true);
    expect(periods.every((period) => period.x < WIDE)).toBe(true);
  });

  it("names the year above the months at a year", () => {
    const { periods } = ticksFor(scaleFor("year"));

    expect(periods.length).toBeGreaterThanOrEqual(2);
    expect(periods.every((period) => period.label === YEAR.format(period.at))).toBe(true);
    expect(periods.every((period) => new Date(period.at).getMonth() === 0)).toBe(true);
  });
});

describe("ticksFor at a custom span", () => {
  it("switches from days to Mondays when a two-week view gets narrow", () => {
    const { ticks } = ticksFor(scaleFor("twoWeeks", 300));

    expect(labeledDates(ticks).every((day) => day.getDay() === 1)).toBe(true);
    expect(minorDates(ticks).length).toBeGreaterThan(0);
  });

  it("labels Mondays and marks the days between a month and a quarter", () => {
    const { ticks, periods } = ticksFor(scaleOver(days(55), 1400));

    expect(labeledDates(ticks).every((day) => day.getDay() === 1)).toBe(true);
    expect(minorDates(ticks).length).toBeGreaterThan(labeledDates(ticks).length);
    expect(periods.every((period) => new Date(period.at).getDate() === 1)).toBe(true);
  });

  it("drops the day ticks between a quarter and a year", () => {
    const { ticks } = ticksFor(scaleOver(days(200), 1400));

    expect(labeledDates(ticks).every((day) => day.getDay() === 1)).toBe(true);
    expect(minorDates(ticks)).toEqual([]);
  });

  it("labels days once a close zoom gives each day room", () => {
    const { ticks } = ticksFor(scaleOver(days(MIN_ZOOM_SPAN_DAYS), 800));

    expect(labeledDates(ticks).length).toBeGreaterThanOrEqual(MIN_ZOOM_SPAN_DAYS - 1);
    expect(ticks.every((tick) => tick.label === DAY_NUMBER.format(tick.at))).toBe(true);
  });

  it("thins month labels on a squeezed two-year view and keeps the same months while panning", () => {
    const narrow = 400;
    const domain = domainAt({ span: days(MAX_ZOOM_SPAN_DAYS), at: NOW, ratio: TODAY_RATIO });
    const { ticks } = ticksFor(createTimelineScale({ domain, width: narrow }));
    const { ticks: panned } = ticksFor(
      createTimelineScale({
        domain: panDomain({ domain, deltaPx: 30, width: narrow }),
        width: narrow,
      }),
    );
    const labeledAt = new Set(labeledDates(ticks).map((month) => month.getTime()));
    const shared = labeledDates(panned).filter((month) => month.getTime() < domain.end);

    expect(labeledDates(ticks).every((month) => month.getDate() === 1)).toBe(true);
    expect(minorDates(ticks).length).toBeGreaterThan(0);
    expect(shared.every((month) => labeledAt.has(month.getTime()))).toBe(true);
  });

  it("keeps labels apart at every span and lane width", () => {
    for (const spanDays of [5, 9, 21, 42, 55, 120, 240, 500, 730]) {
      for (const width of [400, 800, 1400]) {
        const xs = ticksFor(scaleOver(days(spanDays), width))
          .ticks.filter((tick) => tick.label !== undefined)
          .map((tick) => tick.x);
        const gaps = xs.slice(1).map((x, index) => x - xs[index]);

        expect(gaps.every((gap) => gap >= MIN_LABEL_GAP_PX)).toBe(true);
      }
    }
  });
});

describe("gridLinesFor", () => {
  it("draws a line at every labelled tick and a stronger one where a month starts", () => {
    const axis = ticksFor(
      createTimelineScale({
        domain: domainAt({
          span: zoomSpan("month"),
          at: new Date(2026, 10, 3).getTime(),
          ratio: 0.5,
        }),
        width: WIDE,
      }),
    );
    const lines = gridLinesFor(axis);
    const majors = lines.filter((line) => line.major);
    const times = lines.map((line) => line.at);

    expect(majors.map((line) => new Date(line.at).getDate())).toEqual([1]);
    expect(
      lines.filter((line) => !line.major).every((line) => new Date(line.at).getDay() === 1),
    ).toBe(true);
    expect(new Set(times).size).toBe(times.length);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("follows the axis at a custom span", () => {
    const axis = ticksFor(scaleOver(days(55), 1400));
    const lines = gridLinesFor(axis);

    expect(
      lines.filter((line) => line.major).every((line) => new Date(line.at).getDate() === 1),
    ).toBe(true);
    expect(
      lines.filter((line) => !line.major).every((line) => new Date(line.at).getDay() === 1),
    ).toBe(true);
  });
});
