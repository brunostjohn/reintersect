import { describe, expect, it } from "@effect/vitest";
import { weekStartOf, weekStarts } from "./weeks";

const at = (iso: string) => Date.parse(iso);

describe("passport weeks", () => {
  it("starts every week on Monday 00:00 UTC", () => {
    expect(weekStartOf(at("2026-10-07T15:30:00.000Z"))).toBe(at("2026-10-05T00:00:00.000Z"));
    expect(weekStartOf(at("2026-10-05T00:00:00.000Z"))).toBe(at("2026-10-05T00:00:00.000Z"));
    expect(weekStartOf(at("2026-10-11T23:59:59.999Z"))).toBe(at("2026-10-05T00:00:00.000Z"));
    expect(weekStartOf(at("2026-01-01T08:00:00.000Z"))).toBe(at("2025-12-29T00:00:00.000Z"));
  });

  it("lists dense weeks from the start week to the end week", () => {
    expect(
      weekStarts({
        startAt: at("2026-09-16T12:00:00.000Z"),
        endAt: at("2026-10-07T09:00:00.000Z"),
      }),
    ).toStrictEqual([
      at("2026-09-14T00:00:00.000Z"),
      at("2026-09-21T00:00:00.000Z"),
      at("2026-09-28T00:00:00.000Z"),
      at("2026-10-05T00:00:00.000Z"),
    ]);
  });

  it("keeps one week when the range starts and ends in the same week", () => {
    expect(
      weekStarts({
        startAt: at("2026-10-05T01:00:00.000Z"),
        endAt: at("2026-10-11T22:00:00.000Z"),
      }),
    ).toStrictEqual([at("2026-10-05T00:00:00.000Z")]);
  });

  it("keeps the start week when the end precedes the start", () => {
    expect(
      weekStarts({
        startAt: at("2026-10-07T00:00:00.000Z"),
        endAt: at("2026-09-01T00:00:00.000Z"),
      }),
    ).toStrictEqual([at("2026-10-05T00:00:00.000Z")]);
  });
});
