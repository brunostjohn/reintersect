/// <reference types="jest" />

import { mergedConversationTarget } from "./mergedConversation";

it("waits while the conversation is still loading", () => {
  expect(mergedConversationTarget("a", undefined)).toBeUndefined();
});

it("stays on a conversation that was never merged", () => {
  expect(mergedConversationTarget("a", { mergedIntoPostId: null })).toBeUndefined();
});

it("redirects a merged conversation to the one it merged into", () => {
  expect(mergedConversationTarget("a", { mergedIntoPostId: "b" })).toBe("b");
});

it("never redirects a conversation into itself", () => {
  expect(mergedConversationTarget("a", { mergedIntoPostId: "a" })).toBeUndefined();
});
