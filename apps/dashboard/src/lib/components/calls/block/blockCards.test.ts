import { describe, expect, it } from "vitest";
import { CALLS_BLOCK_SHOWN, callsBlockCards, isLiveCard, shownCallsBlockCards } from "./blockCards";
import { CALL_FIXTURE_NOW, callFixture } from "./callFixtures";
import { callMirrorFixture } from "./mirrorFixtures";

const MINUTE = 60_000;

describe("callsBlockCards", () => {
  it("merges this circle's calls with mirrored calls, newest first", () => {
    const cards = callsBlockCards({
      calls: [
        callFixture({ id: "call-new", createdAt: CALL_FIXTURE_NOW - MINUTE }),
        callFixture({ id: "call-old", createdAt: CALL_FIXTURE_NOW - 60 * MINUTE }),
      ],
      mirrors: [callMirrorFixture({ id: "mirror-mid", createdAt: CALL_FIXTURE_NOW - 20 * MINUTE })],
      nowMs: CALL_FIXTURE_NOW,
    });

    expect(cards.map(({ kind, id }) => [kind, id])).toEqual([
      ["call", "call-new"],
      ["mirror", "mirror-mid"],
      ["call", "call-old"],
    ]);
  });

  it("drops cancelled mirrors and instant mirrors nobody started", () => {
    const cards = callsBlockCards({
      calls: [],
      mirrors: [
        callMirrorFixture({ id: "mirror-cancelled", status: "cancelled" }),
        callMirrorFixture({
          id: "mirror-unstarted",
          status: "scheduled",
          scheduledFor: null,
          startedAt: null,
        }),
        callMirrorFixture({ id: "mirror-live" }),
      ],
      nowMs: CALL_FIXTURE_NOW,
    });

    expect(cards.map(({ id, state }) => [id, state])).toEqual([["mirror-live", "live"]]);
    expect(cards.every(isLiveCard)).toBe(true);
  });
});

describe("shownCallsBlockCards", () => {
  const endedCalls = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      callFixture({
        id: `call-${index}`,
        status: "ended",
        createdAt: CALL_FIXTURE_NOW - (index + 1) * MINUTE,
      }),
    );

  it("shows the newest calls until the block is expanded", () => {
    const cards = callsBlockCards({ calls: endedCalls(10), mirrors: [], nowMs: CALL_FIXTURE_NOW });

    expect(shownCallsBlockCards(cards, false).map(({ id }) => id)).toEqual(
      Array.from({ length: CALLS_BLOCK_SHOWN }, (_, index) => `call-${index}`),
    );
    expect(shownCallsBlockCards(cards, true)).toHaveLength(10);
  });

  it("keeps an older live call in view", () => {
    const cards = callsBlockCards({
      calls: [
        ...endedCalls(5),
        callFixture({ id: "call-live-old", createdAt: CALL_FIXTURE_NOW - 600 * MINUTE }),
      ],
      mirrors: [],
      nowMs: CALL_FIXTURE_NOW,
    });

    expect(shownCallsBlockCards(cards, false).map(({ id }) => id)).toEqual([
      "call-0",
      "call-1",
      "call-2",
      "call-live-old",
    ]);
  });
});
