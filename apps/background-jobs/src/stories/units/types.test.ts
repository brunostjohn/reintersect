import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Option } from "effect";
import {
  agentChatUnitKey,
  callUnitKey,
  codingSessionUnitKey,
  conversationUnitKey,
  dmPairUnitKeyPrefix,
  dmWindowUnitKey,
  STORY_UNIT_WORKSPACE_ROOM,
  storyUnitGateColumns,
} from "./types.ts";

describe("story unit keys", () => {
  it("prefixes each source id with its kind", () => {
    expect(conversationUnitKey("post1")).toBe("conv:post1");
    expect(callUnitKey("call1")).toBe("call:call1");
    expect(agentChatUnitKey("chat1")).toBe("agent:chat1");
    expect(codingSessionUnitKey("session1")).toBe("coding:session1");
  });

  it("orders the two members of a DM window key", () => {
    const forward = dmWindowUnitKey({
      memberId: "alice",
      otherMemberId: "bob",
      firstMessageId: "m1",
    });
    const backward = dmWindowUnitKey({
      memberId: "bob",
      otherMemberId: "alice",
      firstMessageId: "m1",
    });

    expect(forward).toBe("dm:alice:bob:m1");
    expect(backward).toBe(forward);
  });

  it("shares the pair prefix with every window of the pair", () => {
    const key = dmWindowUnitKey({ memberId: "bob", otherMemberId: "alice", firstMessageId: "m9" });

    expect(dmPairUnitKeyPrefix("alice", "bob")).toBe("dm:alice:bob:");
    expect(key.startsWith(dmPairUnitKeyPrefix("bob", "alice"))).toBe(true);
  });
});

describe("storyUnitGateColumns", () => {
  it("puts ungated units in the workspace room", () => {
    expect(storyUnitGateColumns(Option.none())).toStrictEqual({
      gateKey: STORY_UNGATED_KEY,
      roomKey: STORY_UNIT_WORKSPACE_ROOM,
    });
  });

  it("uses the gate as the room of a gated unit", () => {
    const circle = circleStoryGate("team1");
    const pair = pairStoryGate("bob", "alice");

    expect(storyUnitGateColumns(Option.some(circle))).toStrictEqual({
      gateKey: "circle:team1",
      roomKey: "circle:team1",
    });
    expect(storyUnitGateColumns(Option.some(pair))).toStrictEqual({
      gateKey: "pair:alice:bob",
      roomKey: "pair:alice:bob",
    });
  });
});
