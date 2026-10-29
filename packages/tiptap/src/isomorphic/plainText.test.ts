import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { htmlToPlainText, plainTextFromContent } from "./plainText";

describe("htmlToPlainText", () => {
  it("strips tags", () => {
    expect(htmlToPlainText("<h1><strong>Hello</strong> world</h1>")).toBe("Hello world");
  });

  it("decodes HTML entities left behind by tag stripping", () => {
    expect(htmlToPlainText("<p>Test assumptions &amp; demonstrate velocity</p>")).toBe(
      "Test assumptions & demonstrate velocity",
    );
    expect(htmlToPlainText("&lt;not a tag&gt; &quot;quoted&quot;")).toBe('<not a tag> "quoted"');
  });

  it("normalizes non-breaking spaces to regular spaces", () => {
    expect(htmlToPlainText("a&nbsp;b")).toBe("a b");
    expect(htmlToPlainText("a\u00A0b")).toBe("a b");
  });

  it("preserves a user-typed literal &nbsp;", () => {
    // The browser serializes the typed text "&nbsp;" as "&amp;nbsp;".
    expect(htmlToPlainText("a &amp;nbsp; b")).toBe("a &nbsp; b");
  });

  it("does not double-decode escaped entity text", () => {
    // The typed text "&amp;" serializes as "&amp;amp;" and must decode back to "&amp;".
    expect(htmlToPlainText("&amp;amp;")).toBe("&amp;");
    expect(htmlToPlainText("&amp;lt;")).toBe("&lt;");
  });
});

describe("plainTextFromContent", () => {
  const doc = (content: JSONContent[]): JSONContent => ({ content, type: "doc" });

  it("returns empty text for missing content", () => {
    expect(plainTextFromContent(null)).toBe("");
    expect(plainTextFromContent(undefined)).toBe("");
  });

  it("concatenates marked inline runs without splitting words", () => {
    expect(
      plainTextFromContent(
        doc([
          {
            content: [
              { text: "bo", type: "text", marks: [{ type: "bold" }] },
              { text: "ld", type: "text" },
            ],
            type: "paragraph",
          },
        ]),
      ),
    ).toBe("bold");
  });

  it("joins blocks with single spaces and collapses whitespace", () => {
    expect(
      plainTextFromContent(
        doc([
          { content: [{ text: "First", type: "text" }], type: "paragraph" },
          { type: "paragraph" },
          { content: [{ text: "  Last  ", type: "text" }], type: "paragraph" },
        ]),
      ),
    ).toBe("First Last");
  });

  it("includes every block when no ignore list is passed", () => {
    expect(
      plainTextFromContent(
        doc([
          {
            content: [{ content: [{ text: "Quoted", type: "text" }], type: "paragraph" }],
            type: "quote",
          },
          { content: [{ text: "Response", type: "text" }], type: "paragraph" },
        ]),
      ),
    ).toBe("Quoted Response");
  });

  it("skips ignored blocks and all of their content", () => {
    expect(
      plainTextFromContent(
        doc([
          { content: [{ text: "Before", type: "text" }], type: "paragraph" },
          {
            content: [{ content: [{ text: "Quoted", type: "text" }], type: "paragraph" }],
            type: "quote",
          },
          { content: [{ text: "After", type: "text" }], type: "paragraph" },
        ]),
        { ignoreBlocks: ["quote"] },
      ),
    ).toBe("Before After");
  });

  it("renders mentions as @labels and emoji as native characters", () => {
    expect(
      plainTextFromContent(
        doc([
          {
            content: [
              { attrs: { id: "member-1", text: "Ada" }, type: "mention" },
              { text: " shipped ", type: "text" },
              { attrs: { name: "rocket" }, type: "emoji" },
            ],
            type: "paragraph",
          },
        ]),
      ),
    ).toBe("@Ada shipped 🚀");
  });

  it("flattens nested list structure", () => {
    expect(
      plainTextFromContent(
        doc([
          {
            content: [
              {
                content: [{ content: [{ text: "One", type: "text" }], type: "paragraph" }],
                type: "listItem",
              },
              {
                content: [{ content: [{ text: "Two", type: "text" }], type: "paragraph" }],
                type: "listItem",
              },
            ],
            type: "bulletList",
          },
        ]),
      ),
    ).toBe("One Two");
  });

  it("reads an integration block as its title and summary", () => {
    expect(
      plainTextFromContent(
        doc([
          { content: [{ text: "Ready to ship.", type: "text" }], type: "paragraph" },
          {
            attrs: {
              blockId: "block_1",
              appId: "app_1",
              blockType: "deploy",
              title: "Deploy web",
              summary: "Ships main to production after approval.",
            },
            type: "integrationBlock",
          },
        ]),
      ),
    ).toBe("Ready to ship. Deploy web Ships main to production after approval.");
    expect(plainTextFromContent(doc([{ attrs: { blockId: "b" }, type: "integrationBlock" }]))).toBe(
      "",
    );
  });

  it("reads a voice memo as its duration", () => {
    expect(
      plainTextFromContent(
        doc([
          { content: [{ text: "Listen", type: "text" }], type: "paragraph" },
          {
            attrs: {
              id: "memo-1",
              durationMs: 102_000,
              peaks: [],
              mimeType: "audio/webm",
              size: 1000,
            },
            type: "voiceMemo",
          },
        ]),
      ),
    ).toBe("Listen Voice memo (1:42)");
    expect(plainTextFromContent(doc([{ attrs: { id: "memo-1" }, type: "voiceMemo" }]))).toBe("");
  });

  it("reads a story title first and skips anchors, prompts and live story blocks", () => {
    expect(
      plainTextFromContent(
        doc([
          {
            attrs: { emoji: "📱" },
            content: [{ text: "Mobile app", type: "text" }],
            type: "storyTitle",
          },
          { attrs: { kind: "now" }, type: "storyRegion" },
          {
            content: [
              { text: "bo", type: "text" },
              { attrs: { id: "abcdefghijklmnopqrstuv" }, type: "hiddenInline" },
              {
                marks: [{ attrs: { gate: "circle:team1" }, type: "gate" }],
                text: "ld",
                type: "text",
              },
            ],
            type: "paragraph",
          },
          { attrs: { id: "abcdefghijklmnopqrstuv" }, type: "hiddenBlock" },
          { content: [{ text: "Summarize this", type: "text" }], type: "agentPrompt" },
          { attrs: { kind: "decisions" }, type: "storyLive" },
          { attrs: { messageIds: ["m1"] }, type: "messageRun" },
          { attrs: { chart: null, sources: [] }, type: "storyChart" },
          {
            attrs: { gate: "circle:team1" },
            content: [{ content: [{ text: "Gated", type: "text" }], type: "paragraph" }],
            type: "privateSection",
          },
        ]),
      ),
    ).toBe("Mobile app bold Gated");
  });
});
