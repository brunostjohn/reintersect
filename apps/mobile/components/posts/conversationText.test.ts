/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { conversationTitle, isBlankDocument } from "./conversationText";

interface MockNode {
  text?: string;
  content?: MockNode[];
}

jest.mock("@reintersect/tiptap/isomorphic", () => {
  const collect = (node: MockNode): string =>
    `${node.text ?? ""}${(node.content ?? []).map(collect).join(" ")}`;

  return {
    plainTextFromContent: (content: MockNode | null | undefined) =>
      content ? collect(content).replace(/\s+/g, " ").trim() : "",
  };
});

const doc = (...content: unknown[]) => ({ type: "doc", content });

const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });

const text = (value: string) => ({ type: "text", text: value });

const EMPTY_DOC = doc(paragraph());

describe("conversationTitle", () => {
  it("keeps the title a person wrote over the machine title", () => {
    expect(
      conversationTitle({ title: doc(paragraph(text("Launch plan"))), aiGeneratedTitle: "Q3" }),
    ).toEqual({ text: "Launch plan", origin: "person" });
  });

  it("falls back to the machine title when the written title is an empty paragraph", () => {
    expect(conversationTitle({ title: EMPTY_DOC, aiGeneratedTitle: "Pricing for Acme" })).toEqual({
      text: "Pricing for Acme",
      origin: "machine",
    });
  });

  it("treats a whitespace-only written title as empty", () => {
    expect(
      conversationTitle({ title: doc(paragraph(text("   "))), aiGeneratedTitle: " Retro " }),
    ).toEqual({ text: "Retro", origin: "machine" });
  });

  it("reads Untitled conversation when neither title has text", () => {
    const untitled = { text: m.common_labels_untitled_post(), origin: "untitled" };

    expect(conversationTitle({ title: EMPTY_DOC, aiGeneratedTitle: null })).toEqual(untitled);
    expect(conversationTitle({ title: null, aiGeneratedTitle: "  " })).toEqual(untitled);
  });
});

describe("isBlankDocument", () => {
  it.each([
    ["a missing body", undefined],
    ["a doc with no blocks", doc()],
    ["the empty paragraph chat conversations store", EMPTY_DOC],
    [
      "paragraphs holding only spaces and line breaks",
      doc(paragraph(text(" "), { type: "hardBreak" })),
    ],
  ])("is blank for %s", (_, content) => {
    expect(isBlankDocument(content)).toBe(true);
  });

  it.each([
    ["written text", doc(paragraph(text("Notes")))],
    ["an image with no text", doc({ type: "image", attrs: { src: "a.png" } })],
    ["a quote with no text", doc({ type: "blockquote", content: [paragraph()] })],
    ["a mention", doc(paragraph({ type: "mention", attrs: { id: "m-1" } }))],
  ])("keeps a body with %s", (_, content) => {
    expect(isBlankDocument(content)).toBe(false);
  });
});
