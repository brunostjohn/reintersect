import type { QuietWindowArrival, QuietWindowConfig, QuietWindowState } from "./types.ts";
import { Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import { advanceQuietWindow, completeQuietWindow } from "./quietWindow.ts";

const PLACE: QuietWindowConfig = {
  quietPeriod: Duration.seconds(2),
  maximumDuration: Duration.seconds(6),
};

const BATCH: QuietWindowConfig = {
  quietPeriod: Duration.seconds(20),
  maximumDuration: Duration.seconds(45),
  maximumCount: 3,
};

const at = (id: string, occurredAt: number): QuietWindowArrival => ({ id, occurredAt });

const arrive = (state: Option.Option<QuietWindowState>, arrival: QuietWindowArrival) =>
  advanceQuietWindow({ state, arrival, config: PLACE });

describe("advanceQuietWindow", () => {
  it("opens a window at the first arrival", () => {
    expect(arrive(Option.none(), at("01A", 1000))).toEqual({
      deadlineAt: 3000,
      state: {
        throughActivityId: "01A",
        startedAt: 1000,
        lastActivityAt: 1000,
        deadlineAt: 3000,
        count: 1,
      },
    });
  });

  it("slides the quiet deadline and caps it at the maximum duration", () => {
    const first = arrive(Option.none(), at("01A", 1000));
    const second = arrive(Option.some(first.state), at("01B", 2500));
    const third = arrive(Option.some(second.state), at("01C", 4000));
    const fourth = arrive(Option.some(third.state), at("01D", 5500));

    expect(second.deadlineAt).toBe(4500);
    expect(third.deadlineAt).toBe(6000);
    expect(fourth.deadlineAt).toBe(7000);
    expect(fourth.state.count).toBe(4);
  });

  it("ignores an arrival whose id is not newer", () => {
    const first = arrive(Option.none(), at("01B", 1000));
    const stale = arrive(Option.some(first.state), at("01A", 1500));
    const duplicate = arrive(Option.some(first.state), at("01B", 1800));

    expect(stale).toEqual(first);
    expect(duplicate).toEqual(first);
  });

  it("keeps the latest activity time when a newer id carries an older clock", () => {
    const first = arrive(Option.none(), at("01A", 2500));
    const second = arrive(Option.some(first.state), at("01B", 2000));

    expect(second.state.lastActivityAt).toBe(2500);
    expect(second.deadlineAt).toBe(4500);
  });

  it("fires at once when the window reaches its maximum count", () => {
    const step = (state: Option.Option<QuietWindowState>, arrival: QuietWindowArrival) =>
      advanceQuietWindow({ state, arrival, config: BATCH });
    const first = step(Option.none(), at("01A", 0));
    const second = step(Option.some(first.state), at("01B", 5000));
    const third = step(Option.some(second.state), at("01C", 9000));

    expect(first.deadlineAt).toBe(20_000);
    expect(second.deadlineAt).toBe(25_000);
    expect(third.deadlineAt).toBe(9000);
  });
});

describe("completeQuietWindow", () => {
  const state: QuietWindowState = {
    throughActivityId: "01C",
    startedAt: 1000,
    lastActivityAt: 4000,
    deadlineAt: 6000,
    count: 3,
  };

  it("clears when everything was digested", () => {
    expect(completeQuietWindow({ state, digestedThroughId: "01C", config: PLACE })).toEqual(
      Option.none(),
    );
    expect(completeQuietWindow({ state, digestedThroughId: "01D", config: PLACE })).toEqual(
      Option.none(),
    );
  });

  it("restarts from the last activity when newer arrivals remain", () => {
    expect(completeQuietWindow({ state, digestedThroughId: "01B", config: PLACE })).toEqual(
      Option.some({
        throughActivityId: "01C",
        startedAt: 4000,
        lastActivityAt: 4000,
        deadlineAt: 6000,
        count: 1,
      }),
    );
  });
});
