/// <reference types="jest" />

import { conversationTitle, isUntitledConversation } from "./rowTitle";

describe("isUntitledConversation", () => {
  it("treats a missing title and the stored placeholder as untitled", () => {
    expect(isUntitledConversation(null)).toBe(true);
    expect(isUntitledConversation("")).toBe(true);
    expect(isUntitledConversation("New Chat")).toBe(true);
    expect(isUntitledConversation("Fix the docs build")).toBe(false);
  });
});

describe("conversationTitle", () => {
  it("shows the localized placeholder for untitled chats and the title otherwise", () => {
    expect(conversationTitle(null)).toBe("New chat");
    expect(conversationTitle("New Chat")).toBe("New chat");
    expect(conversationTitle("Fix the docs build")).toBe("Fix the docs build");
  });
});
