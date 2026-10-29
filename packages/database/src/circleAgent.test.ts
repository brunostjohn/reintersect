import { describe, expect, it } from "vitest";
import { CIRCLE_AGENT_ACTOR_ID, circleAgentReader, isCircleAgentReader } from "./circleAgent.ts";

describe("circleAgentReader", () => {
  it("builds the sentinel subject without a grant key when no circle is granted", () => {
    expect(circleAgentReader({ orgId: "org-1" })).toStrictEqual({
      memberId: CIRCLE_AGENT_ACTOR_ID,
      userId: CIRCLE_AGENT_ACTOR_ID,
      orgId: "org-1",
    });
  });

  it("carries the granted circle", () => {
    expect(circleAgentReader({ orgId: "org-1", grantCircleId: "circle-1" })).toStrictEqual({
      memberId: CIRCLE_AGENT_ACTOR_ID,
      userId: CIRCLE_AGENT_ACTOR_ID,
      orgId: "org-1",
      grantCircleId: "circle-1",
    });
  });

  it("carries a list of granted circles, and no key for an empty list", () => {
    expect(circleAgentReader({ orgId: "org-1", grantCircleIds: ["posts-1"] })).toStrictEqual({
      memberId: CIRCLE_AGENT_ACTOR_ID,
      userId: CIRCLE_AGENT_ACTOR_ID,
      orgId: "org-1",
      grantCircleIds: ["posts-1"],
    });
    expect(circleAgentReader({ orgId: "org-1", grantCircleIds: [] })).toStrictEqual({
      memberId: CIRCLE_AGENT_ACTOR_ID,
      userId: CIRCLE_AGENT_ACTOR_ID,
      orgId: "org-1",
    });
  });
});

describe("isCircleAgentReader", () => {
  it("recognises the sentinel subject", () => {
    expect(isCircleAgentReader(circleAgentReader({ orgId: "org-1" }))).toBe(true);
  });

  it("rejects people and partial sentinels", () => {
    expect(isCircleAgentReader({ memberId: "member-1", userId: "user-1" })).toBe(false);
    expect(isCircleAgentReader({ memberId: CIRCLE_AGENT_ACTOR_ID, userId: "user-1" })).toBe(false);
    expect(isCircleAgentReader({ memberId: "member-1", userId: CIRCLE_AGENT_ACTOR_ID })).toBe(
      false,
    );
  });
});
