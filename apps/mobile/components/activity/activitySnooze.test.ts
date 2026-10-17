/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { snoozeArgs, snoozeChoiceOf } from "./activitySnooze";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activityHome"),
);

const HOUR = 3_600_000;

const MONDAY_9AM_DUBLIN = Date.UTC(2026, 9, 12, 8, 0);

const DUBLIN = { now: MONDAY_9AM_DUBLIN, timeZone: "Europe/Dublin" };

describe("snoozeArgs", () => {
  it.each([
    { preset: "laterToday" as const, until: MONDAY_9AM_DUBLIN + 3 * HOUR },
    { preset: "tomorrow" as const, until: Date.UTC(2026, 9, 13, 8, 0) },
    { preset: "nextWeek" as const, until: Date.UTC(2026, 9, 19, 8, 0) },
  ])("wakes $preset at the member's morning", ({ preset, until }) => {
    expect(snoozeArgs({ id: "item-1", choice: { source: "preset", preset }, ...DUBLIN })).toEqual({
      id: "item-1",
      preset,
      until,
    });
  });

  it("sends no time for until someone replies", () => {
    expect(
      snoozeArgs({ id: "item-1", choice: { source: "preset", preset: "untilReply" }, ...DUBLIN }),
    ).toEqual({ id: "item-1", preset: "untilReply", until: null });
  });

  it("sends a typed time without a preset", () => {
    const until = MONDAY_9AM_DUBLIN + 5 * HOUR;

    expect(snoozeArgs({ id: "item-1", choice: { source: "typed", until }, ...DUBLIN })).toEqual({
      id: "item-1",
      preset: null,
      until,
    });
  });

  it("falls back to UTC mornings without a time zone", () => {
    expect(
      snoozeArgs({
        id: "item-1",
        choice: { source: "preset", preset: "tomorrow" },
        now: MONDAY_9AM_DUBLIN,
        timeZone: null,
      }),
    ).toEqual({ id: "item-1", preset: "tomorrow", until: Date.UTC(2026, 9, 13, 9, 0) });
  });
});

describe("snoozeChoiceOf", () => {
  it("maps the time sheet's choices onto snooze choices", () => {
    expect(snoozeChoiceOf({ source: "typed", untilMs: 42 })).toEqual({
      source: "typed",
      until: 42,
    });
    expect(snoozeChoiceOf({ source: "preset", key: "nextWeek", untilMs: null })).toEqual({
      source: "preset",
      preset: "nextWeek",
    });
  });
});
