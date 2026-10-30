import type { JSONContent } from "@tiptap/core";
import type { PromotionFile, PromotionMessage } from "#chatImport/promotionContent";
import { describe, expect, it } from "@effect/vitest";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Effect, Exit, Option } from "effect";
import {
  buildThreadDocuments,
  messageDocument,
  promotedTitleText,
  replaceSlackFileLink,
  slackFileNode,
} from "#chatImport/promotionContent";

const CREATED_AT = new Date("2026-09-01T12:00:00.000Z");

const message = (
  fields: Partial<PromotionMessage> & Pick<PromotionMessage, "id">,
): PromotionMessage => ({
  provider: "slack",
  content: null,
  plainText: "",
  createdAt: CREATED_AT,
  ...fields,
});

const file = (fields: Partial<PromotionFile> & Pick<PromotionFile, "name">): PromotionFile => ({
  messageId: "parent",
  position: 0,
  mimetype: "application/pdf",
  sizeBytes: 2048,
  permalink: `https://acme.slack.com/files/U1/${fields.name}`,
  status: "pending",
  fileUploadId: null,
  ...fields,
});

const link = (text: string, href: string) => ({
  type: "paragraph",
  content: [{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }],
});

const expectValid = (type: "posts" | "comments" | "title", document: JSONContent) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(validateTiptapDocument({ type, document }));

    expect(Exit.isSuccess(exit)).toBe(true);
  });

describe("promotedTitleText", () => {
  it("keeps the first sentence", () => {
    expect(
      promotedTitleText(message({ id: "a", plainText: "Deploy is stuck. Anyone around?" })),
    ).toBe("Deploy is stuck.");
  });

  it("uses the first non-empty line and collapses whitespace", () => {
    expect(
      promotedTitleText(message({ id: "a", plainText: "\n\n  Heads   up\nthe build is red" })),
    ).toBe("Heads up");
  });

  it("cuts a long sentence at a word boundary with an ellipsis", () => {
    const title = promotedTitleText(
      message({
        id: "a",
        plainText:
          "We need to decide whether the new billing dashboard ships behind a flag or goes straight to every workspace this week",
      }),
    );

    expect(title).toBe(
      "We need to decide whether the new billing dashboard ships behind a flag or goes…",
    );
    expect(title.length).toBeLessThanOrEqual(80);
  });

  it("hard cuts a single word longer than the limit", () => {
    const title = promotedTitleText(message({ id: "a", plainText: "x".repeat(120) }));

    expect(title).toBe(`${"x".repeat(79)}…`);
  });

  it("falls back to the thread date", () => {
    expect(promotedTitleText(message({ id: "a", plainText: "   " }))).toBe(
      "Slack thread from Sep 1, 2026",
    );
  });

  it("names Discord in the fallback for a Discord thread", () => {
    expect(promotedTitleText(message({ id: "a", provider: "discord", plainText: "" }))).toBe(
      "Discord thread from Sep 1, 2026",
    );
  });
});

describe("buildThreadDocuments", () => {
  it.effect("appends the file section and validates every document", () =>
    Effect.gen(function* () {
      const documents = yield* buildThreadDocuments({
        parent: message({
          id: "parent",
          plainText: "Screenshots from the incident",
          content: textDocument("Screenshots from the incident"),
        }),
        threadTitle: Option.none(),
        replies: [message({ id: "reply", plainText: "Thanks", content: textDocument("Thanks") })],
        files: [
          file({
            name: "graph.png",
            mimetype: "image/png",
            status: "uploaded",
            fileUploadId: "upload-image",
          }),
          file({ name: "notes.pdf", position: 1, status: "uploaded", fileUploadId: "upload-pdf" }),
          file({ name: "later.zip", position: 2 }),
          file({ name: "gone.txt", position: 3, status: "skipped", permalink: null }),
          file({ name: "reply.txt", messageId: "reply", status: "failed" }),
        ],
      }).pipe(Effect.map(Option.getOrThrow));

      expect(documents.title).toEqual(textDocument("Screenshots from the incident"));
      expect(documents.content.content).toEqual([
        textDocument("Screenshots from the incident").content?.[0],
        {
          type: "image",
          attrs: { id: "upload-image", src: "upload-image", title: "graph.png", alt: "graph.png" },
        },
        {
          type: "file",
          attrs: { id: "upload-pdf", title: "notes.pdf", type: "application/pdf", size: 2048 },
        },
        link("later.zip", "https://acme.slack.com/files/U1/later.zip"),
      ]);
      expect(documents.replies).toEqual([
        {
          messageId: "reply",
          content: {
            type: "doc",
            content: [
              textDocument("Thanks").content?.[0],
              link("reply.txt", "https://acme.slack.com/files/U1/reply.txt"),
            ],
          },
        },
      ]);

      yield* expectValid("title", documents.title);
      yield* expectValid("posts", documents.content);
      yield* Effect.forEach(documents.replies, ({ content }) => expectValid("comments", content));
    }),
  );

  it.effect("falls back to plain paragraphs when the converted body is invalid", () =>
    Effect.gen(function* () {
      const documents = yield* buildThreadDocuments({
        parent: message({
          id: "parent",
          plainText: "First line\nSecond line",
          content: { type: "doc", content: [{ type: "notANode" }] },
        }),
        threadTitle: Option.none(),
        replies: [],
        files: [],
      }).pipe(Effect.map(Option.getOrThrow));

      expect(documents.content).toEqual(textDocument(["First line", "Second line"]));
      yield* expectValid("posts", documents.content);
    }),
  );

  it.effect("drops an empty reply and gives up on an empty parent", () =>
    Effect.gen(function* () {
      const withEmptyReply = yield* buildThreadDocuments({
        parent: message({ id: "parent", plainText: "Question" }),
        threadTitle: Option.none(),
        replies: [message({ id: "empty" })],
        files: [],
      });
      const emptyParent = yield* buildThreadDocuments({
        parent: message({ id: "parent" }),
        threadTitle: Option.none(),
        replies: [message({ id: "reply", plainText: "Answer" })],
        files: [],
      });

      expect(Option.map(withEmptyReply, ({ replies }) => replies)).toEqual(Option.some([]));
      expect(emptyParent).toEqual(Option.none());
    }),
  );

  it.effect("titles the conversation with the source thread title when there is one", () =>
    Effect.gen(function* () {
      const parent = message({
        id: "parent",
        plainText: "Deploy is stuck. Anyone around?",
        content: textDocument("Deploy is stuck. Anyone around?"),
      });
      const replies = [
        message({ id: "reply", plainText: "On it", content: textDocument("On it") }),
      ];
      const titled = yield* buildThreadDocuments({
        parent,
        threadTitle: Option.some("  Deploy   incident review "),
        replies,
        files: [],
      }).pipe(Effect.map(Option.getOrThrow));
      const blank = yield* buildThreadDocuments({
        parent,
        threadTitle: Option.some("   "),
        replies,
        files: [],
      }).pipe(Effect.map(Option.getOrThrow));
      const long = yield* buildThreadDocuments({
        parent,
        threadTitle: Option.some("word ".repeat(30)),
        replies,
        files: [],
      }).pipe(Effect.map(Option.getOrThrow));

      expect(titled.title).toEqual(textDocument("Deploy incident review"));
      expect(blank.title).toEqual(textDocument("Deploy is stuck."));
      expect(long.title).toEqual(
        textDocument(promotedTitleText(message({ id: "long", plainText: "word ".repeat(30) }))),
      );
      yield* expectValid("title", titled.title);
    }),
  );
});

describe("messageDocument", () => {
  it.effect("keeps a plain-text message's text when it carries files", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        message: message({ id: "parent", plainText: "Notes from the call\nAction items inside" }),
        files: [
          file({ name: "notes.pdf", status: "uploaded", fileUploadId: "upload-pdf" }),
          file({ name: "later.zip", position: 1 }),
        ],
      }).pipe(Effect.map(Option.getOrThrow));

      expect(document.content).toEqual([
        ...(textDocument(["Notes from the call", "Action items inside"]).content ?? []),
        {
          type: "file",
          attrs: { id: "upload-pdf", title: "notes.pdf", type: "application/pdf", size: 2048 },
        },
        link("later.zip", "https://acme.slack.com/files/U1/later.zip"),
      ]);
      yield* expectValid("comments", document);
    }),
  );

  it.effect("keeps a file-only message as its file section", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "posts",
        message: message({ id: "parent" }),
        files: [file({ name: "notes.pdf", status: "uploaded", fileUploadId: "upload-pdf" })],
      }).pipe(Effect.map(Option.getOrThrow));

      expect(document.content).toEqual([
        {
          type: "file",
          attrs: { id: "upload-pdf", title: "notes.pdf", type: "application/pdf", size: 2048 },
        },
      ]);
      yield* expectValid("posts", document);
    }),
  );
});

describe("replaceSlackFileLink", () => {
  const permalink = "https://acme.slack.com/files/U1/report.pdf";
  const node = slackFileNode({
    fileUploadId: "upload-1",
    name: "report.pdf",
    mimetype: "application/pdf",
    sizeBytes: 10,
  });

  it.effect("swaps the link paragraph for the file node", () =>
    Effect.gen(function* () {
      const replaced = replaceSlackFileLink(
        {
          type: "doc",
          content: [
            textDocument("Report attached").content?.[0] ?? {},
            link("report.pdf", permalink),
          ],
        },
        { permalink, node },
      );

      expect(replaced.content?.[1]).toEqual(node);
      yield* expectValid("posts", replaced);
    }),
  );

  it("leaves the document unchanged when the link is gone", () => {
    const edited = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "see " },
            {
              type: "text",
              text: "report.pdf",
              marks: [{ type: "link", attrs: { href: permalink } }],
            },
          ],
        },
      ],
    };

    expect(replaceSlackFileLink(edited, { permalink, node })).toBe(edited);
  });
});
