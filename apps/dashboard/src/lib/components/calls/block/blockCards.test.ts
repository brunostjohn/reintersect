import { describe, expect, it } from "vitest";
import { callsBlockCards, isLiveCard } from "./blockCards";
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
