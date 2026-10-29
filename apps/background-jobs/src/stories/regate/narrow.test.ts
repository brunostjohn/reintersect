import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { HashSet, Option } from "effect";
import { coverageTarget, heldCheck, needsNarrowing } from "./narrow.ts";
import { RegateEntity } from "./types.ts";

const CIRCLE = circleStoryGate("team-c");

const OTHER_CIRCLE = circleStoryGate("team-d");

const CHAT = agentChatStoryGate("chat-x");

const SAFE_OTHER_FOR_CHAT = HashSet.make(`${OTHER_CIRCLE}\u0000${CHAT}`);

describe("needsNarrowing", () => {
  it("narrows ungated material as soon as its place is gated", () => {
    expect(
      needsNarrowing({ held: null, gate: CIRCLE, target: CIRCLE, safe: HashSet.empty() }),
    ).toBe(true);
  });

  it("leaves material that already carries the new gate or the chat's own gate", () => {
    expect(
      needsNarrowing({ held: CIRCLE, gate: CIRCLE, target: CIRCLE, safe: HashSet.empty() }),
    ).toBe(false);
    expect(
      needsNarrowing({ held: CHAT, gate: OTHER_CIRCLE, target: CHAT, safe: HashSet.empty() }),
    ).toBe(false);
  });

  it("keeps a held gate whose readers can all still read the source", () => {
    expect(
      needsNarrowing({ held: OTHER_CIRCLE, gate: CIRCLE, target: CHAT, safe: SAFE_OTHER_FOR_CHAT }),
    ).toBe(false);
  });

  it("narrows a held gate that lets in people who lost access", () => {
    expect(
      needsNarrowing({ held: OTHER_CIRCLE, gate: CIRCLE, target: CIRCLE, safe: HashSet.empty() }),
    ).toBe(true);
  });
});

describe("heldCheck", () => {
  it("only asks about held gates that differ from both the new gate and the coverage target", () => {
    expect(heldCheck({ held: null, gate: CIRCLE, target: CHAT })).toStrictEqual(Option.none());
    expect(heldCheck({ held: CIRCLE, gate: CIRCLE, target: CHAT })).toStrictEqual(Option.none());
    expect(heldCheck({ held: CHAT, gate: CIRCLE, target: CHAT })).toStrictEqual(Option.none());
    expect(heldCheck({ held: OTHER_CIRCLE, gate: CIRCLE, target: CHAT })).toStrictEqual(
      Option.some({ held: OTHER_CIRCLE, target: CHAT }),
    );
  });
});

describe("coverageTarget", () => {
  it("checks an agent chat against everyone who can read the chat", () => {
    expect(coverageTarget(RegateEntity.AgentChat({ agentConversationId: "chat-x" }), CIRCLE)).toBe(
      CHAT,
    );
  });

  it("checks circle material against the circle gate itself", () => {
    expect(
      coverageTarget(RegateEntity.Conversation({ postId: "post-1", teamId: "team-c" }), CIRCLE),
    ).toBe(CIRCLE);
  });
});
