import type { ActivityPersonView } from "./types";
import { describe, expect, it } from "vitest";
import { reasonText, reasonTone } from "./activityReasons";

const MAYA: ActivityPersonView = {
  id: "member-maya",
  name: "Maya Chen",
  firstName: "Maya",
  image: null,
};

describe("reasonText", () => {
  it("names the agent from its kind on your own run", () => {
    expect(reasonText({ reason: "agentApproval", actor: null, agentKind: "claudeCode" })).toBe(
      "Claude Code needs your approval",
    );
  });

  it("says whose agent it is when someone else started the turn", () => {
    expect(reasonText({ reason: "agentFailed", actor: MAYA, agentKind: "codex" })).toBe(
      "Maya's Codex couldn't finish",
    );
  });

  it("falls back to your agent when the chat's kind is unknown", () => {
    expect(reasonText({ reason: "agentQuestion", actor: null, agentKind: null })).toBe(
      "Your agent asked you something",
    );
  });

  it("uses the person's first name, and reads without one", () => {
    expect(reasonText({ reason: "waitingOnYou", actor: MAYA, agentKind: null })).toBe(
      "Maya is waiting on you",
    );
    expect(reasonText({ reason: "waitingOnYou", actor: null, agentKind: null })).toBe(
      "Someone is waiting on you",
    );
  });

  it("has no person behind an answer from Reintersect in a direct message", () => {
    expect(reasonText({ reason: "agentAnswered", actor: null, agentKind: null })).toBe(
      "Reintersect answered",
    );
  });

  it("says who moved a conversation out of a direct message, and reads without them", () => {
    expect(reasonText({ reason: "movedFromDm", actor: MAYA, agentKind: null })).toBe(
      "Maya moved a conversation here from a direct message",
    );
    expect(reasonText({ reason: "movedFromDm", actor: null, agentKind: null })).toBe(
      "A conversation moved here from a direct message",
    );
  });
});

describe("reasonTone", () => {
  it("tints the row icon only for reasons that carry a tone", () => {
    expect(reasonTone("waitingOnYou")).toContain("amber");
    expect(reasonTone("agentFailed")).toContain("destructive");
    expect(reasonTone("inConversation")).toBeUndefined();
    expect(reasonTone(undefined)).toBeUndefined();
  });
});
