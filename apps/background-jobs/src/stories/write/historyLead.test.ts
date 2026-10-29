import type { StoryHistoryLevel, StoryHistoryPeriod } from "#stories/write/historyLead";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Option } from "effect";
import {
  blockHistoryPeriod,
  coveringDates,
  coveringPeriodLabel,
  datedPeriod,
  historyLead,
  historyPeriodEnd,
  historyPeriodLabel,
  historyPeriodOf,
} from "#stories/write/historyLead";
import { block } from "#stories/write/testFixtures";

const day = (iso: string) => DateTime.unsafeMake(`${iso}T00:00:00.000Z`);

const isoRange = ({ at, until }: ReturnType<typeof coveringDates>) => ({
  at: DateTime.formatIsoDateUtc(at),
  until: Option.map(until, DateTime.formatIsoDateUtc),
});

describe("History dates as data", () => {
  it("reads a dated entry back as the period it covers", () => {
    expect(
      Array.map(
        [
          { at: day("2026-10-03"), until: Option.none() },
          { at: day("2026-09-01"), until: Option.some(day("2026-09-30")) },
          { at: day("2026-07-01"), until: Option.some(day("2026-09-30")) },
          { at: day("2025-01-01"), until: Option.some(day("2025-12-31")) },
          { at: day("2025-01-01"), until: Option.some(day("2026-12-31")) },
        ],
        (dated) => {
          const { level, start } = datedPeriod(dated);

          return [level, DateTime.formatIsoDateUtc(start)];
        },
      ),
    ).toStrictEqual([
      ["day", "2026-10-03"],
      ["month", "2026-09-01"],
      ["quarter", "2026-07-01"],
      ["year", "2025-01-01"],
      ["year", "2025-01-01"],
    ]);
  });

  it("stores the smallest whole period a fold covers", () => {
    expect(
      Array.map(
        [
          [period("day", "2026-09-03"), period("day", "2026-09-20")],
          [period("day", "2026-09-03"), period("day", "2026-09-03")],
          [period("month", "2026-07-01"), period("day", "2026-09-20")],
          [period("day", "2025-12-30"), period("day", "2026-01-02")],
        ] as const,
        ([first, second]) => isoRange(coveringDates([first, second])),
      ),
    ).toStrictEqual([
      { at: "2026-09-01", until: Option.some("2026-09-30") },
      { at: "2026-09-03", until: Option.none() },
      { at: "2026-07-01", until: Option.some("2026-09-30") },
      { at: "2025-01-01", until: Option.some("2026-12-31") },
    ]);
  });

  it("prefers the stored date and falls back to a leading date in the text", () => {
    expect(
      Option.map(
        blockHistoryPeriod(
          block("h1", {
            region: "history",
            sentences: [{ text: "Sep 9, 2026: The plan grew.", cites: [] }],
            dated: { at: day("2026-10-03"), until: Option.none() },
          }),
        ),
        ({ start }) => DateTime.formatIsoDateUtc(start),
      ),
    ).toStrictEqual(Option.some("2026-10-03"));
    expect(
      Option.map(
        blockHistoryPeriod(
          block("h1", {
            region: "history",
            sentences: [{ text: "Sep 9, 2026: The plan grew.", cites: [] }],
          }),
        ),
        ({ start }) => DateTime.formatIsoDateUtc(start),
      ),
    ).toStrictEqual(Option.some("2026-09-09"));
  });
});

const period = (level: StoryHistoryLevel, iso: string): StoryHistoryPeriod => ({
  level,
  start: DateTime.unsafeMake(`${iso}T00:00:00.000Z`),
});

const parsed = (text: string) =>
  Option.map(historyPeriodOf(text), ({ level, start }) => ({
    level,
    start: DateTime.formatIso(start),
  }));

describe("historyPeriodLabel", () => {
  it("writes each period the way History leads read", () => {
    expect(
      Array.map(
        [
          period("day", "2026-10-23"),
          period("month", "2026-09-01"),
          period("quarter", "2026-07-01"),
          period("year", "2025-01-01"),
        ],
        (each) => historyLead(historyPeriodLabel(each)),
      ),
    ).toStrictEqual(["Oct 23, 2026: ", "Sep 2026: ", "Q3 2026: ", "2025: "]);
  });
});

describe("historyPeriodEnd", () => {
  it("ends each period on its last day", () => {
    expect(
      Array.map(
        [
          period("day", "2026-10-23"),
          period("month", "2026-09-01"),
          period("quarter", "2026-10-01"),
          period("year", "2025-01-01"),
        ],
        (each) => DateTime.formatIso(historyPeriodEnd(each)),
      ),
    ).toStrictEqual([
      "2026-10-23T00:00:00.000Z",
      "2026-09-30T00:00:00.000Z",
      "2026-12-31T00:00:00.000Z",
      "2025-12-31T00:00:00.000Z",
    ]);
  });
});

describe("historyPeriodOf", () => {
  it("reads every lead format back to the period it names", () => {
    expect(
      Array.map(
        ["Oct 23, 2026: Shipped.", "Sep 2026: Shipped.", "Q3 2026: Shipped.", "2025: Shipped."],
        parsed,
      ),
    ).toStrictEqual([
      Option.some({ level: "day", start: "2026-10-23T00:00:00.000Z" }),
      Option.some({ level: "month", start: "2026-09-01T00:00:00.000Z" }),
      Option.some({ level: "quarter", start: "2026-07-01T00:00:00.000Z" }),
      Option.some({ level: "year", start: "2025-01-01T00:00:00.000Z" }),
    ]);
  });

  it("refuses dates that don't exist and text without a lead", () => {
    expect(
      Array.map(["Feb 31, 2026: Shipped.", "Q5 2026: Shipped.", "We picked the vendor."], parsed),
    ).toStrictEqual([Option.none(), Option.none(), Option.none()]);
  });
});

describe("coveringPeriodLabel", () => {
  it("names the smallest period that holds every entry", () => {
    expect(
      Array.map(
        [
          [period("day", "2026-10-23"), period("day", "2026-10-23")],
          [period("day", "2026-10-03"), period("day", "2026-10-23")],
          [period("day", "2026-07-03"), period("day", "2026-09-23")],
          [period("month", "2026-08-01"), period("day", "2026-09-23")],
          [period("quarter", "2026-07-01"), period("day", "2026-12-23")],
          [period("year", "2025-01-01"), period("day", "2025-12-23")],
          [period("day", "2025-12-30"), period("day", "2026-01-02")],
        ] as const,
        ([first, second]) => coveringPeriodLabel([first, second]),
      ),
    ).toStrictEqual([
      "Oct 23, 2026",
      "Oct 2026",
      "Q3 2026",
      "Q3 2026",
      "2026",
      "2025",
      "2025 to 2026",
    ]);
  });
});
