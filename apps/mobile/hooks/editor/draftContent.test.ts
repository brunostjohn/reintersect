/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { Option } from "effect";
import {
  draftContentFromHtml,
  draftHtml,
  EMPTY_DRAFT_CONTENT,
  editorShapedContent,
  sameDraftContent,
} from "./draftContent";
import { editorDraftSignature, reconcileEditorDraft } from "./draftReconcile";
import { textDoc } from "./draftTestContent";

jest.mock("@reintersect/tiptap/isomorphic", () => ({
  isEmptyContent: jest.requireActual("./draftTestContent").isEmptyContentMock,
}));
jest.mock("@reintersect/zero/helpers", () => ({
  EDITOR_DRAFT_TTL: jest.requireActual<typeof import("effect")>("effect").Duration.weeks(2),
}));

const NOW = 1_800_000_000_000;

const webDraft = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      attrs: { textAlign: null },
      content: [{ type: "text", text: "Ship it on Friday" }],
    },
  ],
};

const typedOnPhone = () =>
  Option.getOrThrow(
    Option.flatMap(Option.flatMap(editorShapedContent(webDraft), draftHtml), draftContentFromHtml),
  );

describe("editorShapedContent", () => {
  it("settles a web draft whose JSON carries attrs the phone editor drops", () => {
    const shaped = Option.getOrThrow(editorShapedContent(webDraft));
    const editor = { content: typedOnPhone(), targetReplyId: null, internal: undefined };

    expect(editorDraftSignature({ ...editor, content: webDraft })).not.toBe(
      editorDraftSignature(editor),
    );
    expect(
      reconcileEditorDraft({
        remote: {
          content: shaped,
          targetReplyId: null,
          internal: undefined,
          targetId: "team-1",
          updatedAt: NOW - 1000,
        },
        editor,
        clean: false,
        opening: true,
        confirmed: true,
        localUpdatedAt: NOW,
        seenAt: null,
        rejectedSignature: null,
        now: NOW,
      }),
    ).toEqual({ kind: "settle", updatedAt: NOW - 1000 });
  });

  it("can't shape a web draft the phone editor can't hold", () => {
    const table = { type: "doc", content: [{ type: "table", content: [] }] };

    expect(Option.isNone(editorShapedContent(table))).toBe(true);
  });

  it("wraps the encoded draft so the native editor parses it as HTML", () => {
    const html = Option.getOrThrow(draftHtml(textDoc("Hi")));

    expect(html.startsWith("<html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
  });
});

describe("sameDraftContent", () => {
  it("treats every empty document as the same draft", () => {
    expect(sameDraftContent(EMPTY_DRAFT_CONTENT, textDoc(""))).toBe(true);
  });

  it("tells apart drafts with different text", () => {
    expect(sameDraftContent(textDoc("one"), textDoc("two"))).toBe(false);
  });
});
