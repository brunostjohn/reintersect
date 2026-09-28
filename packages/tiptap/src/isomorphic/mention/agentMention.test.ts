import { describe, expect, it } from "vitest";
import { serializeAgentMention, toMentionable } from "#isomorphic/mention/agentMention.ts";

describe("serializeAgentMention", () => {
  it("serializes the mention types the agent contract knows", () => {
    expect(serializeAgentMention({ itemType: "person", id: "member-1", label: "Fabia" })).toBe(
      '<Mention type="person" id="member-1" label="Fabia" />',
    );
    expect(serializeAgentMention({ itemType: "post", id: "post-1", label: "Launch" })).toBe(
      '<Mention type="conversation" id="post-1" label="Launch" />',
    );
  });

  it("leaves an agent conversation mention to its plain label", () => {
    expect(
      serializeAgentMention({
        itemType: "agentConversation",
        id: "conversation-1",
        label: "Pricing rethink",
      }),
    ).toBeUndefined();
  });

  it("leaves a Reintersect mention to its plain label", () => {
    expect(
      serializeAgentMention({ itemType: "reintersect", id: "reintersect", label: "Reintersect" }),
    ).toBeUndefined();
    expect(toMentionable("reintersect")).toBeUndefined();
  });

  it("does not accept an agent conversation coming back from the agent", () => {
    expect(toMentionable("agentConversation")).toBeUndefined();
    expect(toMentionable("conversation")).toBe("post");
  });
});
