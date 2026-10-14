import { describe, expect, it } from "vitest";
import { conversationTitle, isUntitledConversation } from "./conversationTitle";

describe("conversationTitle", () => {
  it("shows the copy for a chat without a title or with the stored placeholder", () => {
    expect(conversationTitle(null)).toBe("New chat");
    expect(conversationTitle("New Chat")).toBe("New chat");
    expect(isUntitledConversation("New Chat")).toBe(true);
    expect(isUntitledConversation(undefined)).toBe(true);
  });

  it("keeps a real title as written", () => {
    expect(conversationTitle("Pricing rethink")).toBe("Pricing rethink");
    expect(isUntitledConversation("Pricing rethink")).toBe(false);
  });
});
