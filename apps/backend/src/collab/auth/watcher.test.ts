import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, circleStoryGate, memberStoryGate } from "@reintersect/effect/schema";
import { Option } from "effect";
import { revocationAction } from "#collab/auth/watcher";

const CIRCLE = circleStoryGate("circle1");
const CHAT = agentChatStoryGate("chat1");
const OWN = memberStoryGate("member1");

describe("revocationAction", () => {
  it("revokes a reader who lost the story audience, whatever they held", () => {
    expect(revocationAction({ before: [CIRCLE, OWN], after: Option.none() })).toBe("revoke");
    expect(revocationAction({ before: [], after: Option.none() })).toBe("revoke");
  });

  it("moves a reader at once when a gate they held is gone", () => {
    expect(revocationAction({ before: [CIRCLE, OWN], after: Option.some([OWN]) })).toBe("moveNow");
    expect(revocationAction({ before: [CIRCLE], after: Option.some([]) })).toBe("moveNow");
  });

  it("moves at once when a reader loses one gate and gains another", () => {
    expect(revocationAction({ before: [CIRCLE, OWN], after: Option.some([OWN, CHAT]) })).toBe(
      "moveNow",
    );
  });

  it("moves a reader after the grace when they only gained gates", () => {
    expect(revocationAction({ before: [OWN], after: Option.some([OWN, CHAT]) })).toBe("moveLater");
    expect(revocationAction({ before: [], after: Option.some([CIRCLE]) })).toBe("moveLater");
  });

  it("leaves an unchanged signature alone, ignoring order and duplicates", () => {
    expect(
      revocationAction({ before: [CIRCLE, OWN], after: Option.some([OWN, CIRCLE, OWN]) }),
    ).toBe("none");
    expect(revocationAction({ before: [OWN, OWN], after: Option.some([OWN]) })).toBe("none");
    expect(revocationAction({ before: [], after: Option.some([]) })).toBe("none");
  });
});
