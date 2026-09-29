// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Editor } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Effect, Either, Schema } from "effect";
import { afterEach } from "vitest";
import { projectAnchorText } from "#isomorphic/anchor/projectAnchorText.ts";
import { getContentStatus, hasInteractiveNode } from "#isomorphic/contentHelpers.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { projectDocumentSegments, projectPreviewSegments } from "#isomorphic/projection.ts";
import { quoteNode } from "#isomorphic/quote/attrs.ts";
import { quoteContentBlocks } from "#isomorphic/quote/content.ts";
import {
  TiptapDocumentValidationSchema,
  TiptapDraftSchema,
  TiptapTitleSchema,
} from "#isomorphic/validators.ts";
import { convertToMarkdown, convertToPlainText } from "#server/index.ts";
import {
  clonePoll,
  isPollComplete,
  type PollAttrs,
  PollDeadlineSchema,
  pollDefinitionEqual,
  pollText,
} from "./attrs.ts";
import { getPolls } from "./content.ts";
import { makePollNode } from "./extension.ts";

const attrs: PollAttrs = {
  id: "pollone",
  question: "When should we ship?",
  options: [
    { id: "optionone", label: "Monday" },
    { id: "optiontwo", label: "Tuesday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: false,
};

const documentFor = (pollAttrs: PollAttrs): JSONContent => ({
  type: "doc",
  content: [makePollNode(pollAttrs)],
});

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("poll validation", () => {
  it.each(["posts", "comments"] as const)("accepts complete polls in %s", (type) => {
    expect(
      Either.isRight(
        Schema.decodeUnknownEither(TiptapDocumentValidationSchema)({
          type,
          document: documentFor(attrs),
        }),
      ),
    ).toBe(true);
  });

  it.each(["title", "messages", "decisions", "agentPrompt", "resolutionNote"] as const)(
    "rejects polls in %s",
    (type) => {
      expect(
        Either.isLeft(
          Schema.decodeUnknownEither(TiptapDocumentValidationSchema)({
            type,
            document: documentFor(attrs),
          }),
        ),
      ).toBe(true);
    },
  );

  it("rejects poll nodes at either depth in title validation", () => {
    const poll = makePollNode(attrs);
    expect(Schema.is(TiptapTitleSchema)(documentFor(attrs))).toBe(false);
    expect(
      Schema.is(TiptapTitleSchema)({
        ...poll,
        content: [{ type: "paragraph", content: [{ type: "text", text: "title" }] }],
      }),
    ).toBe(false);
  });

  it("keeps incomplete polls saveable as drafts but not publishable", () => {
    const draft = documentFor({
      ...attrs,
      question: "",
      options: attrs.options.map((option) => ({ ...option, label: "" })),
    });

    expect(Schema.is(TiptapDraftSchema)(draft)).toBe(true);
    expect(getContentStatus(draft).ready).toBe(false);
    expect(getContentStatus(documentFor(attrs)).ready).toBe(true);
    expect(hasInteractiveNode(draft)).toBe(true);
  });

  it("rejects blank, duplicate, oversized, and malformed definitions", () => {
    const invalid: unknown[] = [
      { ...attrs, question: " \n " },
      { ...attrs, question: "x".repeat(301) },
      { ...attrs, options: [{ id: "optionone", label: "Monday" }] },
      { ...attrs, options: [...attrs.options, { id: "third", label: " monday " }] },
      { ...attrs, options: [...attrs.options, { id: "optionone", label: "Wednesday" }] },
      { ...attrs, options: [...attrs.options, { id: "third", label: " " }] },
      { ...attrs, options: [...attrs.options, { id: "third", label: "x".repeat(201) }] },
      {
        ...attrs,
        options: Array.from({ length: 21 }, (_, id) => ({ id: `${id}`, label: `${id}` })),
      },
      { ...attrs, closesAt: Number.NaN },
      { ...attrs, closesAt: -1 },
      { ...attrs, closesAt: 8_640_000_000_000_001 },
      { ...attrs, allowMultiple: "true" },
      { ...attrs, id: "poll:crafted" },
      { ...attrs, id: "x".repeat(65) },
      { ...attrs, options: [...attrs.options, { id: "third option", label: "Friday" }] },
    ];

    expect(invalid.every((value) => !isPollComplete(value))).toBe(true);
  });

  it("limits deadlines to valid JavaScript dates", () => {
    expect(Schema.is(PollDeadlineSchema)(null)).toBe(true);
    expect(Schema.is(PollDeadlineSchema)(0)).toBe(true);
    expect(Schema.is(PollDeadlineSchema)(8_640_000_000_000_000)).toBe(true);
    expect(Schema.is(PollDeadlineSchema)(8_640_000_000_000_001)).toBe(false);
    expect(Schema.is(PollDeadlineSchema)(-1)).toBe(false);
    expect(Schema.is(PollDeadlineSchema)(Number.NaN)).toBe(false);
  });

  it("rejects repeated poll identities and malformed extraction instead of silently dropping them", () => {
    const duplicate = { type: "doc", content: [makePollNode(attrs), makePollNode(attrs)] };

    expect(getContentStatus(duplicate).ready).toBe(false);
    expect(() => getPolls(duplicate)).toThrow();
    expect(() => getPolls({ type: "doc", content: [{ type: "poll", attrs: {} }] })).toThrow();
  });
});

describe("poll snapshots", () => {
  it("round-trips safe HTML and projects stable question and choices", () => {
    const document = documentFor({ ...attrs, question: "Ship <script> & today?" });
    const extensions = getBaseExtensions({ type: "posts" });
    const html = generateHTML(document, extensions);

    expect(html).toContain('data-type="poll"');
    expect(html).toContain("Ship &lt;script&gt; &amp; today?");
    expect(generateJSON(html, extensions)).toEqual(document);
    expect(projectDocumentSegments(documentFor(attrs))).toEqual([
      { type: "text", text: `${pollText(attrs)}\n` },
    ]);
    expect(projectPreviewSegments(documentFor(attrs))[0]).toMatchObject({
      type: "text",
      text: `${pollText(attrs)}\n`,
    });
    expect(projectAnchorText(document)).toBe("");
  });

  it.effect("retains the question and choices in plain text and Markdown", () =>
    Effect.gen(function* () {
      const document = documentFor(attrs);
      const text = yield* convertToPlainText("posts", document);
      const markdown = yield* convertToMarkdown("comments", document);

      expect(text).toBe(pollText(attrs));
      expect(markdown).toContain(attrs.question);
      expect(markdown).toContain("Monday");
      expect(markdown).toContain("Tuesday");
    }),
  );

  it("copies authored choices with fresh identities and no publication or deadline", () => {
    const source = { ...attrs, published: true, closesAt: 1_800_000_000_000 };
    const identities = ["newpoll", "newoptionone", "newoptiontwo"];
    const copied = clonePoll(source, () => identities.shift() ?? "unallocated");

    expect(copied).toEqual({
      ...attrs,
      id: "newpoll",
      options: [
        { id: "newoptionone", label: "Monday" },
        { id: "newoptiontwo", label: "Tuesday" },
      ],
    });
    expect(source.published).toBe(true);
    expect(source.options).toEqual(attrs.options);
  });

  it("extracts authored polls recursively and flattens quoted polls into inert text", () => {
    const quoted = quoteNode({
      source: { kind: "post", id: "sourcepost" },
      anchor: { exact: attrs.question, prefix: "", suffix: "", start: 0 },
      content: [makePollNode(attrs)],
    });
    const document = {
      type: "doc",
      content: [quoted, { type: "blockquote", content: [makePollNode(attrs)] }],
    };

    expect(getPolls(document)).toEqual([attrs]);
    expect(quoteContentBlocks([makePollNode(attrs)])).toEqual([
      { type: "paragraph", content: [{ type: "text", text: pollText(attrs) }] },
    ]);
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(TiptapDocumentValidationSchema)({ type: "posts", document }),
      ),
    ).toBe(true);
  });

  it("compares wording and option order independently of lifecycle fields", () => {
    expect(pollDefinitionEqual(attrs, { ...attrs, published: true, closesAt: 100 })).toBe(true);
    expect(pollDefinitionEqual(attrs, { ...attrs, question: "Different?" })).toBe(false);
    expect(pollDefinitionEqual(attrs, { ...attrs, allowMultiple: true })).toBe(false);
    expect(pollDefinitionEqual(attrs, { ...attrs, options: [...attrs.options].reverse() })).toBe(
      false,
    );
  });
});

describe("poll editor behavior", () => {
  it("supports editor history and opening a paragraph after a selected poll", () => {
    const editor = new Editor({
      content: documentFor(attrs),
      extensions: getBaseExtensions({ type: "posts" }),
    });

    editors.push(editor);
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("poll", { question: "Ship now?" });
    expect(editor.getJSON().content?.[0].attrs?.question).toBe("Ship now?");
    editor.commands.undo();
    expect(editor.getJSON().content?.[0].attrs?.question).toBe(attrs.question);
    editor.commands.redo();
    expect(editor.getJSON().content?.[0].attrs?.question).toBe("Ship now?");

    editor.commands.setNodeSelection(0);
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );

    expect(editor.getJSON().content?.map(({ type }) => type)).toEqual([
      "poll",
      "paragraph",
      "paragraph",
    ]);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
  });
});
