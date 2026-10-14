import { documentNode, paragraphNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { chatConversationTitle, executeConversationTitle } from "./executeTitle.ts";

const EMPTY_TITLE = documentNode([paragraphNode()]);

describe("chatConversationTitle", () => {
  it("prefers the written title over the machine title", () => {
    expect(chatConversationTitle(textDocument("Pricing page"), "Pricing page launch plan")).toBe(
      "Pricing page",
    );
  });

  it("uses the machine title for a conversation derived from chat", () => {
    expect(chatConversationTitle(EMPTY_TITLE, "Weekly planning call moved to Tuesday")).toBe(
      "Weekly planning call moved to Tuesday",
    );
  });

  it("falls back to Untitled when the conversation has neither title", () => {
    expect(chatConversationTitle(EMPTY_TITLE, null)).toBe("Untitled");
    expect(chatConversationTitle(EMPTY_TITLE)).toBe("Untitled");
  });
});

describe("executeConversationTitle", () => {
  it("prefixes the machine title of a conversation derived from chat", () => {
    expect(executeConversationTitle(EMPTY_TITLE, "Weekly planning call moved to Tuesday")).toBe(
      "Execute: Weekly planning call moved to Tuesday",
    );
  });

  it("prefixes the written title", () => {
    expect(executeConversationTitle(textDocument("Pricing page"), null)).toBe(
      "Execute: Pricing page",
    );
  });
});
