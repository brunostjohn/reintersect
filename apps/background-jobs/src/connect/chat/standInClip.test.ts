import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { tiptapToDiscord, tiptapToSlack } from "@reintersect/tiptap/server";
import { Array } from "effect";
import {
  clipToBudget,
  continuationLine,
  renderWithinBudget,
  STAND_IN_CLIP_BUDGETS,
} from "#connect/chat/standInClip";

const ROOT_URL = "https://shared.reintersect.test/connect/conn_1/key_1";
const VIEW_URL = `${ROOT_URL}?message=message_1#chat-message_1`;
const LINK = `${ROOT_URL}?message=message_1&from=discord_card#chat-message_1`;
const CONTINUES = "Continues in Reintersect";
const WHOLE_SENTENCES = /^Alpha beta gamma delta \d+\.( Epsilon zeta eta theta \d+\.)?$/u;

const continuation = continuationLine(LINK);

const text = (value: string) => paragraphNode([textNode(value)]);

const sentences = (index: number) =>
  `Alpha beta gamma delta ${index}. Epsilon zeta eta theta ${index}.`;

const longDocument = (paragraphs: number) =>
  documentNode(Array.makeBy(paragraphs, (index) => text(sentences(index + 1))));

const listItem = (value: string) => ({ type: "listItem", content: [text(value)] });

const renderDiscord = (content: JSONContent) =>
  tiptapToDiscord({ type: "comments", content, viewUrl: VIEW_URL });

const renderSlack = (content: JSONContent) =>
  tiptapToSlack({ type: "comments", content, viewUrl: VIEW_URL });

describe("clipToBudget", () => {
  it("leaves a message under the budget exactly as it is", () => {
    const document = longDocument(3);

    expect(clipToBudget({ document, budget: 1000, continuation })).toBe(document);
  });

  it("cuts the last block at the end of a sentence", () => {
    const document = documentNode([
      text("First sentence here. Second sentence here. Third sentence is long and gets cut"),
    ]);

    expect(clipToBudget({ document, budget: 50, continuation })).toEqual(
      documentNode([text("First sentence here. Second sentence here."), continuation]),
    );
  });

  it("drops a later block that has no sentence to end on", () => {
    const document = documentNode([
      text("Short one."),
      text("alpha beta gamma delta epsilon zeta eta theta"),
    ]);

    expect(clipToBudget({ document, budget: 30, continuation })).toEqual(
      documentNode([text("Short one."), continuation]),
    );
  });

  it("cuts an opening block with no sentence end at a word, never inside one", () => {
    const document = documentNode([text("alpha beta gamma delta epsilon zeta")]);

    expect(clipToBudget({ document, budget: 20, continuation })).toEqual(
      documentNode([paragraphNode([textNode("alpha beta gamma"), textNode("…")]), continuation]),
    );
  });

  it("cuts a list between items", () => {
    const items = Array.map(["one", "two", "three"], (name) =>
      listItem(`Item number ${name} is here`),
    );
    const document = documentNode([{ type: "bulletList", content: items }]);

    expect(clipToBudget({ document, budget: 60, continuation })).toEqual(
      documentNode([{ type: "bulletList", content: Array.take(items, 2) }, continuation]),
    );
  });
});

describe("renderWithinBudget", () => {
  it("ends a long Discord message on a sentence with the link to the rest", () => {
    const rendering = renderWithinBudget({
      document: longDocument(40),
      provider: "discord",
      viewUrl: LINK,
      render: renderDiscord,
    });
    const parts = rendering.content.split("\n\n");
    const body = Array.dropRight(parts, 2);

    expect(rendering.truncated).toBe(false);
    expect(parts.at(-2)).toBe(`[${CONTINUES}](<${LINK}>)`);
    expect(parts.at(-1)).toContain("View in full on Reintersect");
    expect(body.length).toBeGreaterThan(10);
    expect(body.length).toBeLessThan(40);
    expect(Array.filter(body, (paragraph) => !WHOLE_SENTENCES.test(paragraph))).toEqual([]);
  });

  it("ends a long Slack message with the link to the rest instead of a clipped tail", () => {
    const rendering = renderWithinBudget({
      document: longDocument(300),
      provider: "slack",
      viewUrl: LINK,
      render: renderSlack,
    });
    const blocks = JSON.stringify(rendering.blocks);

    expect(rendering.truncated).toBe(false);
    expect(blocks).toContain(JSON.stringify({ type: "link", url: LINK, text: CONTINUES }));
    expect(blocks).toContain(sentences(1));
    expect(blocks).not.toContain(sentences(300));
    expect(blocks).not.toContain("…");
    expect(blocks).not.toContain("Some of this only renders in Reintersect");
  });

  it("steps down to a smaller cut when the markdown runs longer than the words", () => {
    const starred = Array.join(
      Array.makeBy(430, () => "*a*"),
      " ",
    );
    const rendering = renderWithinBudget({
      document: documentNode([text(starred)]),
      provider: "discord",
      viewUrl: LINK,
      render: renderDiscord,
    });

    expect(starred.length).toBeGreaterThan(STAND_IN_CLIP_BUDGETS.discord);
    expect(rendering.truncated).toBe(false);
    expect(rendering.content).toContain(`[${CONTINUES}](<${LINK}>)`);
  });
});
