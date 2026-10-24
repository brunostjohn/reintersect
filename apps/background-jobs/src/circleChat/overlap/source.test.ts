import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { Duration, Option } from "effect";
import { circleScope } from "#circleChat/testFixtures";
import { isOverlapCircle, overlapCircleReason, sourceCardReason } from "./source.ts";
import { OVERLAP_NOW } from "./testFixtures.ts";

const scope = (fixture: Omit<Parameters<typeof circleScope>[0], "teamId" | "organizationId">) =>
  circleScope({ teamId: "circle", organizationId: REINTERSECT_ORG_ID, ...fixture });

const hoursAgo = (hours: number) => OVERLAP_NOW - Duration.toMillis(Duration.hours(hours));

const card = (fields: Partial<Parameters<typeof sourceCardReason>[0]> = {}) =>
  Option.getOrNull(
    sourceCardReason(
      {
        phase: "discussing",
        lastMessageAtMs: hoursAgo(2),
        authors: [
          { memberId: "ana", messageCount: 2 },
          { memberId: "ben", messageCount: 1 },
        ],
        ...fields,
      },
      OVERLAP_NOW,
    ),
  );

describe("overlap circles", () => {
  it("only lets public, local, unconnected chat circles take part", () => {
    expect(Option.getOrNull(overlapCircleReason(scope({ agentLevel: "low" })))).toBeNull();
    expect(Option.getOrNull(overlapCircleReason(scope({ visibility: "private" })))).toBe("private");
    expect(Option.getOrNull(overlapCircleReason(scope({ external: true })))).toBe("external");
    expect(Option.getOrNull(overlapCircleReason(scope({ connected: true })))).toBe("connected");
    expect(Option.getOrNull(overlapCircleReason(scope({ kind: "posts" })))).toBe("posts_only");
  });

  it("needs Low or higher", () => {
    expect(isOverlapCircle(scope({ agentLevel: "mentions" }))).toBe(false);
    expect(isOverlapCircle(scope({ agentLevel: "low" }))).toBe(true);
    expect(isOverlapCircle(scope({}))).toBe(true);
  });
});

describe("sourceCardReason", () => {
  it("takes a discussing or waiting card with 3 messages from 2 people in the last 3 days", () => {
    expect(card()).toBeNull();
    expect(card({ phase: "waiting" })).toBeNull();
  });

  it("leaves out agreed, doing and closed cards", () => {
    expect(card({ phase: "agreed" })).toBe("phase");
    expect(card({ phase: "doing" })).toBe("phase");
  });

  it("leaves out cards quiet for 3 days", () => {
    expect(card({ lastMessageAtMs: hoursAgo(73) })).toBe("stale");
  });

  it("leaves out cards with fewer than 3 messages or 2 people", () => {
    expect(card({ authors: [{ memberId: "ana", messageCount: 6 }] })).toBe("thin");
    expect(
      card({
        authors: [
          { memberId: "ana", messageCount: 1 },
          { memberId: "ben", messageCount: 1 },
        ],
      }),
    ).toBe("thin");
  });
});
