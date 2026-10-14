import { describe, expect, it } from "vitest";
import { orderUpcoming, pairPartnerId } from "./upcomingCalls";
import { upcomingFixtures, upcomingPairFixture } from "./upcomingFixtures";

const NOW = Date.UTC(2026, 9, 11, 15, 0);

describe("orderUpcoming", () => {
  it("leaves out a call that has no conversation", () => {
    const { live, soon } = upcomingFixtures(NOW);

    const entries = orderUpcoming({
      calls: [live, { ...soon, id: "call-dm", postId: null }],
      mirrors: [],
      nowMs: NOW,
    });

    expect(entries.map(({ call }) => call.id)).toStrictEqual([live.id]);
  });

  it("lists a planned call between two people among the scheduled calls, by start time", () => {
    const { soon, later } = upcomingFixtures(NOW);
    const pair = upcomingPairFixture({ nowMs: NOW, startsInMs: 2 * 60 * 60_000 });

    const entries = orderUpcoming({ calls: [later, pair, soon], mirrors: [], nowMs: NOW });

    expect(entries.map(({ kind, call }) => [kind, call.id])).toStrictEqual([
      ["call", soon.id],
      ["pair", "call-pair"],
      ["call", later.id],
    ]);
  });
});

describe("pairPartnerId", () => {
  it("is the other person, whichever side the viewer is on", () => {
    const pair = { dmMemberAId: "member-ada", dmMemberBId: "member-sam" };

    expect(pairPartnerId(pair, "member-ada")).toBe("member-sam");
    expect(pairPartnerId(pair, "member-sam")).toBe("member-ada");
  });
});
