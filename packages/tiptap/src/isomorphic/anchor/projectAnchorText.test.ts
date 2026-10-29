import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { projectAnchorText } from "#isomorphic/anchor/index.ts";

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  marks,
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

describe("projectAnchorText", () => {
  it("terminates every block node with a newline", () => {
    const document = doc(
      paragraph(text("Intro")),
      { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph(text("one"))] },
          { type: "listItem", content: [paragraph(text("two"))] },
        ],
      },
      { type: "blockquote", content: [paragraph(text("quoted"))] },
      { type: "codeBlock", content: [text("const a = 1;")] },
    );

    expect(projectAnchorText(document)).toBe(
      "Intro\nTitle\none\n\ntwo\n\nquoted\n\nconst a = 1;\n",
    );
  });

  it("renders hard breaks as newlines", () => {
    expect(projectAnchorText(doc(paragraph(text("a"), { type: "hardBreak" }, text("b"))))).toBe(
      "a\nb\n",
    );
  });

  it("renders mentions from their attrs and falls back without them", () => {
    const document = doc(
      paragraph(
        text("Ping "),
        { type: "mention", attrs: { itemType: "person", id: "member-1", text: "Fabia" } },
        text(" and "),
        { type: "mention", attrs: { text: "Ghost" } },
        text(" and "),
        { type: "mention" },
      ),
    );

    expect(projectAnchorText(document)).toBe("Ping @Fabia and @Ghost and @mention\n");
  });

  it("renders external references through their text form", () => {
    const document = doc(
      paragraph(text("See "), {
        type: "externalReference",
        attrs: {
          provider: "linear",
          kind: "issue",
          identifier: "REI-1",
          title: "Fix it",
          url: "https://linear.app/reintersect/issue/REI-1",
        },
      }),
    );

    expect(projectAnchorText(document)).toMatch(/^See REI-1 · Fix it \(https:\/\/linear\.app/);
  });

  it("projects native message chips and blocks as stable neutral text", () => {
    const attrs = {
      provider: "reintersect",
      identifier: "message:message_1",
      url: "https://app.reintersect.com/circles/acme#chat-message_1",
      title: "Cached private message prose",
    };
    const document = doc(
      paragraph(text("See "), { type: "externalReference", attrs }, text(" before deploying.")),
      { type: "referenceBlock", attrs },
      paragraph(text("Done")),
    );

    expect(projectAnchorText(document)).toBe("See Message before deploying.\nMessage\nDone\n");
  });

  it("renders emoji characters and drops unknown ones", () => {
    const document = doc(
      paragraph(
        text("hi "),
        { type: "emoji", attrs: { name: "smile" } },
        { type: "emoji", attrs: { name: "not_an_emoji" } },
        { type: "emoji" },
      ),
    );

    expect(projectAnchorText(document)).toBe("hi 😄\n");
  });

  it("skips quote nodes entirely", () => {
    const document = doc(
      { type: "quote", attrs: { sourceId: "post-1" }, content: [paragraph(text("hidden"))] },
      paragraph(text("reply")),
    );

    expect(projectAnchorText(document)).toBe("reply\n");
  });

  it("ignores marks", () => {
    const document = doc(
      paragraph(text("bold", [{ type: "bold" }]), text(" "), text("code", [{ type: "code" }])),
    );

    expect(projectAnchorText(document)).toBe("bold code\n");
  });

  it("projects table cells like the static walker reads their paragraphs, row by row", () => {
    const cell = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });
    const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
    const document = doc(
      paragraph(text("Intro")),
      {
        type: "table",
        content: [
          row(
            cell("tableHeader", paragraph(text("Owner"))),
            cell("tableHeader", paragraph(text("Status"))),
          ),
          row(
            cell("tableCell", paragraph({ type: "mention", attrs: { text: "Fabia" } })),
            cell("tableCell", paragraph(text("Ship")), paragraph()),
          ),
        ],
      },
      paragraph(text("Outro")),
    );

    expect(projectAnchorText(document)).toBe("Intro\nOwner\nStatus\n@Fabia\nShip\n\nOutro\n");
  });

  it("terminates the story title like a block and projects no story-only text", () => {
    const anchor = { type: "hiddenInline", attrs: { id: "abcdefghijklmnopqrstuv" } };
    const gate = [{ type: "gate", attrs: { gate: "circle:team1" } }];
    const document = doc(
      { type: "storyTitle", attrs: { emoji: null }, content: [text("Mobile app")] },
      { type: "storyRegion", attrs: { kind: "now" } },
      paragraph(text("We "), anchor, text("shipped", gate)),
      { type: "hiddenBlock", attrs: { id: "abcdefghijklmnopqrstuv" } },
      { type: "agentPrompt", content: [text("Summarize this")] },
      { type: "storyLive", attrs: { kind: "people" } },
      { type: "messageRun", attrs: { messageIds: ["m1"] } },
      { type: "storyChart", attrs: { chart: null, sources: [] } },
      {
        type: "privateSection",
        attrs: { gate: "circle:team1" },
        content: [paragraph(text("Gated"))],
      },
    );

    expect(projectAnchorText(document)).toBe("Mobile app\nWe shipped\nGated\n");
  });
});
