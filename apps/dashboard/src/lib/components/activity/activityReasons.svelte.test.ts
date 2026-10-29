import type { ActivityPersonView } from "./types";
import { describe, expect, it } from "vitest";
import { needsYouLabel, reasonText, reasonTone, untitledLabel } from "./activityReasons";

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

  it("says Reintersect changed your words in a story, and who mentioned you in one", () => {
    expect(reasonText({ reason: "storyUpdated", actor: null, agentKind: null })).toBe(
      "Reintersect updated what you wrote",
    );
    expect(reasonText({ reason: "mentioned", actor: MAYA, agentKind: null })).toBe(
      "Maya mentioned you",
    );
  });
});

describe("untitledLabel", () => {
  it("names an untitled story as a story", () => {
    expect(untitledLabel("story")).toBe("Untitled story");
    expect(untitledLabel("conversation")).toBe("Untitled");
  });
});

describe("reasonTone", () => {
  it("tints the row icon only for reasons that carry a tone", () => {
    expect(reasonTone("waitingOnYou")).toContain("tone-warning");
    expect(reasonTone("agentFailed")).toContain("destructive");
    expect(reasonTone("inConversation")).toBeUndefined();
    expect(reasonTone("storyUpdated")).toBeUndefined();
    expect(reasonTone(undefined)).toBeUndefined();
  });
});

describe("needsYouLabel", () => {
  it("names the one thing a row asks for", () => {
    expect(needsYouLabel({ requestVerbs: ["reply"] })).toBe("Needs your reply");
    expect(needsYouLabel({ requestVerbs: ["approve"] })).toBe("Needs your approval");
    expect(needsYouLabel({ requestVerbs: ["answer"] })).toBe("Needs your answer");
  });

  it("counts several requests and falls back when the ask is unknown", () => {
    expect(needsYouLabel({ requestVerbs: ["reply", null] })).toBe("2 requests need you");
    expect(needsYouLabel({ requestVerbs: ["join"] })).toBe("Needs you");
    expect(needsYouLabel({ requestVerbs: [null] })).toBe("Needs you");
    expect(needsYouLabel({ requestVerbs: [] })).toBe("Needs you");
  });
});

describe("circle and publish request reasons", () => {
  it("names who added you and who asked to publish", () => {
    expect(reasonText({ reason: "addedToCircle", actor: MAYA, agentKind: null })).toBe(
      "Maya added you to this circle",
    );
    expect(reasonText({ reason: "addedToCircle", actor: null, agentKind: null })).toBe(
      "You were added to this circle",
    );
    expect(reasonText({ reason: "appPublishRequested", actor: MAYA, agentKind: null })).toBe(
      "Maya asked to publish an app",
    );
  });
});
