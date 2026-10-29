/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityPersonView } from "./types";
import {
  needsYouLabel,
  REASON_GLYPHS,
  reasonText,
  reasonTone,
  SNOOZE_PRESETS,
  SUBJECT_ICONS,
  untitledLabel,
  VERB_LABELS,
} from "./activityReasons";

jest.mock("@reintersect/effect/schema", () => ({
  HARNESS_MODEL_PROVIDER: { claudeCode: "AnthropicClaudeCode", codex: "OpenAICodex" },
}));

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

  it("ignores a person on reasons that never name one", () => {
    expect(reasonText({ reason: "agreed", actor: MAYA, agentKind: null })).toBe(
      "Sounds agreed, and you're in it",
    );
  });

  it("says Reintersect changed your words in a story", () => {
    expect(reasonText({ reason: "storyUpdated", actor: null, agentKind: null })).toBe(
      "Reintersect updated what you wrote",
    );
  });
});

describe("reasonTone", () => {
  it("tints the row icon only for reasons that carry a tone", () => {
    expect(reasonTone("waitingOnYou")).toBe("waiting");
    expect(reasonTone("decided")).toBe("settled");
    expect(reasonTone("agentFailed")).toBe("failed");
    expect(reasonTone("inConversation")).toBeUndefined();
    expect(reasonTone(undefined)).toBeUndefined();
  });

  it("gives every reason a glyph", () => {
    expect(Object.values(REASON_GLYPHS).every(({ icon }) => icon !== undefined)).toBe(true);
  });

  it("gives every subject a glyph, stories included", () => {
    expect(Object.values(SUBJECT_ICONS).every((icon) => icon !== undefined)).toBe(true);
    expect(SUBJECT_ICONS.story).toBeDefined();
    expect(reasonTone("storyUpdated")).toBeUndefined();
  });
});

describe("labels", () => {
  it("names untitled subjects by their kind", () => {
    expect(untitledLabel("dm")).toBe("Direct message");
    expect(untitledLabel("chatMessage")).toBe("Message in a circle");
    expect(untitledLabel("promise")).toBe("Promise");
    expect(untitledLabel("call")).toBe("Untitled");
    expect(untitledLabel("story")).toBe("Untitled story");
  });

  it("labels verbs and snooze presets like the web", () => {
    expect(VERB_LABELS.join()).toBe("Join");
    expect(VERB_LABELS.callBack()).toBe("Call back");
    expect(SNOOZE_PRESETS.map(({ preset, label }) => [preset, label()])).toEqual([
      ["laterToday", "Later today"],
      ["tomorrow", "Tomorrow morning"],
      ["nextWeek", "Next week"],
    ]);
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
