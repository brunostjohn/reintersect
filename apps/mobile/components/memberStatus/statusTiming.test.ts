/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  clearAfterOptions,
  clearAfterTiming,
  initialClearAfter,
  KEEP_UNTIL,
  ONLINE_PRESENCE_ARGS,
  presetPresenceArgs,
  presetUntil,
  TYPED_UNTIL,
  typedPresenceArgs,
  whenChoicePresenceArgs,
} from "./statusTiming";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/memberStatus"),
);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TUESDAY_MORNING = Date.UTC(2026, 9, 13, 9, 30);
const UTC_CLOCK = { now: TUESDAY_MORNING, timeZone: "UTC" };

describe("presetUntil", () => {
  it("adds the fixed durations to now", () => {
    expect(presetUntil({ duration: "30m", ...UTC_CLOCK })).toBe(TUESDAY_MORNING + 30 * MINUTE);
    expect(presetUntil({ duration: "1h", ...UTC_CLOCK })).toBe(TUESDAY_MORNING + HOUR);
    expect(presetUntil({ duration: "4h", ...UTC_CLOCK })).toBe(TUESDAY_MORNING + 4 * HOUR);
  });

  it("ends Today at the end of the member's day", () => {
    expect(presetUntil({ duration: "today", ...UTC_CLOCK })).toBe(
      Date.UTC(2026, 9, 13, 23, 59, 59, 999),
    );
    expect(
      presetUntil({ duration: "today", now: TUESDAY_MORNING, timeZone: "America/New_York" }),
    ).toBe(Date.UTC(2026, 9, 14, 3, 59, 59, 999));
  });

  it("ends This week on Sunday night", () => {
    expect(presetUntil({ duration: "week", ...UTC_CLOCK })).toBe(
      Date.UTC(2026, 9, 18, 23, 59, 59, 999),
    );
  });

  it("never ends Until I turn it off", () => {
    expect(presetUntil({ duration: "forever", ...UTC_CLOCK })).toBeNull();
  });
});

describe("presence override args", () => {
  it("clears the override for Online", () => {
    expect(ONLINE_PRESENCE_ARGS).toEqual({ override: null, until: null });
  });

  it("sends a preset with its duration and until", () => {
    expect(presetPresenceArgs({ override: "dnd", duration: "1h", ...UTC_CLOCK })).toEqual({
      override: "dnd",
      until: TUESDAY_MORNING + HOUR,
      duration: "1h",
      source: "preset",
    });
    expect(
      presetPresenceArgs({ override: "invisible", duration: "forever", ...UTC_CLOCK }),
    ).toEqual({ override: "invisible", until: null, duration: "forever", source: "preset" });
  });

  it("sends a typed time without a duration", () => {
    expect(typedPresenceArgs("idle", TUESDAY_MORNING + 90 * MINUTE)).toEqual({
      override: "idle",
      until: TUESDAY_MORNING + 90 * MINUTE,
      source: "typed",
    });
  });

  it("maps a When sheet choice to the same args", () => {
    expect(
      whenChoicePresenceArgs("dnd", { source: "typed", untilMs: TUESDAY_MORNING + HOUR }),
    ).toEqual({ override: "dnd", until: TUESDAY_MORNING + HOUR, source: "typed" });
    expect(
      whenChoicePresenceArgs("idle", {
        source: "preset",
        key: "4h",
        untilMs: TUESDAY_MORNING + 4 * HOUR,
      }),
    ).toEqual({
      override: "idle",
      until: TUESDAY_MORNING + 4 * HOUR,
      duration: "4h",
      source: "preset",
    });
    expect(
      whenChoicePresenceArgs("invisible", { source: "preset", key: "forever", untilMs: null }),
    ).toEqual({ override: "invisible", until: null, duration: "forever", source: "preset" });
  });
});

describe("clear after", () => {
  const kept = TUESDAY_MORNING + 2 * HOUR;

  it("starts a new status on Today", () => {
    expect(initialClearAfter(null)).toBe("today");
    expect(clearAfterOptions(null)).toEqual(["30m", "1h", "4h", "today", "week", "forever"]);
  });

  it("keeps the time an existing status already clears at", () => {
    expect(initialClearAfter({ emoji: "🌴", text: null, until: kept })).toBe(KEEP_UNTIL);
    expect(clearAfterOptions(kept)).toEqual([
      KEEP_UNTIL,
      "30m",
      "1h",
      "4h",
      "today",
      "week",
      "forever",
    ]);
  });

  it("starts on Until I turn it off for a status that never clears", () => {
    expect(initialClearAfter({ emoji: "🌴", text: "On holiday", until: null })).toBe("forever");
  });

  it("resolves the timing each choice saves", () => {
    const base = { keptUntil: kept, typedUntil: TUESDAY_MORNING + 3 * HOUR, ...UTC_CLOCK };

    expect(clearAfterTiming({ clearAfter: KEEP_UNTIL, ...base })).toEqual({ until: kept });
    expect(clearAfterTiming({ clearAfter: TYPED_UNTIL, ...base })).toEqual({
      until: TUESDAY_MORNING + 3 * HOUR,
      source: "typed",
    });
    expect(clearAfterTiming({ clearAfter: "30m", ...base })).toEqual({
      until: TUESDAY_MORNING + 30 * MINUTE,
      duration: "30m",
      source: "preset",
    });
    expect(clearAfterTiming({ clearAfter: "forever", ...base })).toEqual({
      until: null,
      duration: "forever",
      source: "preset",
    });
  });
});
