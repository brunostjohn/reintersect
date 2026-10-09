import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  decisionVisible,
  visibleCallWhere,
  visibleDecisionWhere,
  visiblePostsWhere,
} from "./viewVisibility";

const connect = { teamId: "team", until: Option.none<Date>(), publicPostId: Option.none<string>() };

const publicLink = { ...connect, publicPostId: Option.some("post") };

const decidedAt = new Date("2026-09-01T12:00:00.000Z");

describe("connect view visibility", () => {
  it("keeps the Connect rules when there is no public post", () => {
    expect(visiblePostsWhere(connect)).not.toHaveProperty("AND");
    expect(visibleDecisionWhere(connect)).toStrictEqual({ crossable: true });
    expect(visibleCallWhere(connect)).not.toHaveProperty("AND");
    expect(
      decisionVisible({
        visibility: connect,
        decision: { crossable: false, createdAt: decidedAt },
      }),
    ).toBe(false);
  });

  it("restricts posts to the public post without replacing a caller's own id", () => {
    expect({ id: "other", ...visiblePostsWhere(publicLink) }).toMatchObject({
      id: "other",
      AND: [{ id: "post" }],
    });
  });

  it("drops the crossable gate for a public post but keeps the time bound", () => {
    const until = { ...publicLink, until: Option.some(new Date("2026-08-01T00:00:00.000Z")) };

    expect(visibleDecisionWhere(publicLink)).toStrictEqual({});
    expect(
      decisionVisible({
        visibility: publicLink,
        decision: { crossable: false, createdAt: decidedAt },
      }),
    ).toBe(true);
    expect(
      decisionVisible({ visibility: until, decision: { crossable: true, createdAt: decidedAt } }),
    ).toBe(false);
  });

  it("matches no calls for a public post", () => {
    expect({ id: { in: ["call"] }, ...visibleCallWhere(publicLink) }).toMatchObject({
      id: { in: ["call"] },
      AND: [{ id: { in: [] } }],
    });
  });
});
