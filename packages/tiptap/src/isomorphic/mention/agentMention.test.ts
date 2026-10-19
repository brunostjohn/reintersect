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

  it("serializes an agent chat using the same conversation contract", () => {
    expect(
      serializeAgentMention({
        itemType: "agentConversation",
        id: "conversation-1",
        label: "Pricing rethink",
      }),
    ).toBe('<Mention type="conversation" id="conversation-1" label="Pricing rethink" />');
  });

  it("leaves a Reintersect mention to its plain label", () => {
    expect(
      serializeAgentMention({ itemType: "reintersect", id: "reintersect", label: "Reintersect" }),
    ).toBeUndefined();
    expect(toMentionable("reintersect")).toBeUndefined();
  });

  it("accepts one conversation form without exposing the agent chat storage type", () => {
    expect(toMentionable("agentConversation")).toBeUndefined();
    expect(toMentionable("conversation")).toBe("post");
  });
});
