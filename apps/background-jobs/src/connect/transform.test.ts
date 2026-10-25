import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  documentNode,
  MentionIdSchema,
  makeMentionNode,
  paragraphNode,
  parseReferenceUrl,
  personMentionNode,
  textNode,
  voiceMemoNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect, HashMap, HashSet, Layer } from "effect";
import { NO_COPIES } from "#connect/copies/types";
import { contentHash, transformForPeer } from "#connect/transform";

const SHARED_POST_ID = "post-shared";

const NO_DATABASE = Layer.succeed(PrismaService, {} as never);

const memoRows = (rows: ReadonlyArray<unknown>) =>
  Layer.succeed(PrismaService, {
    voiceMemo: { findMany: () => Effect.succeed(rows) },
  } as never);

const memoAttrs = (id: string) => ({
  id,
  durationMs: 102_000,
  peaks: [0.2, 0.9],
  mimeType: "audio/webm",
  size: 48_000,
});

const scope = {
  teamId: "team-launch",
  sharedIds: HashSet.make(SHARED_POST_ID),
  calls: HashMap.empty(),
};

const link = (text: string, href: string) => textNode(text, [{ type: "link", attrs: { href } }]);

const YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const tableCell = (type: "tableHeader" | "tableCell", content: ReadonlyArray<JSONContent>) => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [paragraphNode(content)],
});

const tableRow = (...cells: ReadonlyArray<JSONContent>) => ({
  type: "tableRow",
  content: [...cells],
});

const postMention = (id: string, text: string) =>
  makeMentionNode({
    itemType: "post",
    id: MentionIdSchema.make(id),
    text,
    emoji: null,
    contextLabel: "Secret board",
  });

describe("transformForPeer", () => {
  it.effect("preserves only explicitly mapped person mentions across workspaces", () =>
    Effect.gen(function* () {
      const result = yield* transformForPeer({
        content: documentNode([
          paragraphNode([
            personMentionNode("external-person", "Ada"),
            personMentionNode("unknown-person", "Unknown"),
          ]),
        ]),
        type: "posts",
        copies: NO_COPIES,
        scope: { ...scope, personMentionIds: HashMap.make(["external-person", "native-person"]) },
      });

      expect(result).toEqual(
        documentNode([
          paragraphNode([personMentionNode("native-person", "Ada"), textNode("@Unknown")]),
        ]),
      );
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("turns mentions, custom emoji and references into text and links", () =>
    Effect.gen(function* () {
      const content = documentNode([
        paragraphNode([
          textNode("Hi "),
          personMentionNode("member-1", "Ada"),
          textNode(" "),
          { type: "customEmoji", attrs: { id: "emoji-1", name: "partyparrot" } },
          textNode(" see "),
          {
            type: "externalReference",
            attrs: {
              provider: "github",
              identifier: "acme/repo#123",
              url: "https://github.com/acme/repo/pull/123",
              title: "Cap the memory window",
            },
          },
          textNode(" and "),
          postMention(SHARED_POST_ID, "Launch plan"),
        ]),
        paragraphNode([textNode("Bold", [{ type: "bold" }])]),
      ]);

      const result = yield* transformForPeer({ content, type: "posts", copies: NO_COPIES, scope });

      expect(result).toEqual(
        documentNode([
          paragraphNode([
            textNode("Hi "),
            textNode("@Ada"),
            textNode(" "),
            textNode(":partyparrot:"),
            textNode(" see "),
            link("Cap the memory window", "https://github.com/acme/repo/pull/123"),
            textNode(" and "),
            textNode("Launch plan"),
          ]),
          paragraphNode([textNode("Bold", [{ type: "bold" }])]),
        ]),
      );
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("hides mentions, quotes and references of conversations the partner cannot see", () =>
    Effect.gen(function* () {
      const content = documentNode([
        paragraphNode([
          textNode("Compare "),
          postMention("post-private", "Acquisition shortlist"),
          textNode(" with "),
          {
            type: "externalReference",
            attrs: {
              provider: "reintersect",
              identifier: "post:post-private",
              url: "https://app.reintersect.com/circles/secret-board/conversation/post-private",
              title: "Acquisition shortlist",
            },
          },
        ]),
        {
          type: "quote",
          attrs: {
            source: { kind: "post", id: "post-private" },
            anchor: { exact: "the price", prefix: "", suffix: "", start: 0 },
          },
          content: [paragraphNode([textNode("The acquisition price is 40M")])],
        },
      ]);

      const result = yield* transformForPeer({ content, type: "posts", copies: NO_COPIES, scope });

      expect(result).toEqual(
        documentNode([
          paragraphNode([
            textNode("Compare "),
            textNode("a conversation"),
            textNode(" with "),
            textNode("a conversation"),
          ]),
          {
            type: "blockquote",
            content: [
              paragraphNode([textNode("A quote from a conversation that is not shared here")]),
            ],
          },
        ]),
      );
      expect(JSON.stringify(result)).not.toMatch(
        /Acquisition|acquisition|Secret board|secret-board/,
      );
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("points uploads at the peer's copies and names the ones it could not copy", () =>
    Effect.gen(function* () {
      const video = {
        title: "walkthrough.mp4",
        size: 2048,
        type: "video/mp4",
        durationMs: 42_000,
        aspectRatio: "16:9",
      };
      const content: JSONContent = documentNode([
        paragraphNode([
          textNode("See "),
          { type: "videoMoment", attrs: { assetId: "upload-3", timeMs: 12_000, label: "Intro" } },
          textNode(" and "),
          { type: "videoMoment", attrs: { assetId: "upload-9", timeMs: 1000, label: "Other" } },
        ]),
        {
          type: "image",
          attrs: { id: "upload-1", src: "upload-1", title: null, alt: "Diagram", width: 800 },
        },
        { type: "file", attrs: { id: "upload-2", title: "plan.pdf", size: 12, type: "pdf" } },
        { type: "video", attrs: { id: "upload-3", ...video } },
        { type: "image", attrs: { id: "upload-4", src: "upload-4", title: null, alt: "Chart" } },
      ]);
      const copies = {
        ...NO_COPIES,
        targets: HashMap.make(["upload-1", "copy1"], ["upload-2", "copy2"], ["upload-3", "copy3"]),
        owned: HashSet.make("copy1", "copy2", "copy3"),
      };

      const result = yield* transformForPeer({ content, type: "posts", copies, scope });

      expect(result).toEqual(
        documentNode([
          paragraphNode([
            textNode("See "),
            { type: "videoMoment", attrs: { assetId: "copy3", timeMs: 12_000, label: "Intro" } },
            textNode(" and "),
            textNode("Other"),
          ]),
          {
            type: "image",
            attrs: { id: "copy1", src: "copy1", title: null, alt: "Diagram", width: 800 },
          },
          { type: "file", attrs: { id: "copy2", title: "plan.pdf", size: 12, type: "pdf" } },
          { type: "video", attrs: { id: "copy3", ...video } },
          paragraphNode([textNode("Chart")]),
        ]),
      );
      expect(JSON.stringify(result)).not.toMatch(/\/connect\//u);
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("carries a GIF across as the image it is and names an upload with no copy", () =>
    Effect.gen(function* () {
      const gif = {
        type: "image",
        attrs: { src: "https://media.klipy.com/party.gif", alt: "Party", title: null },
      };
      const content: JSONContent = documentNode([
        paragraphNode([textNode("Shipped.")]),
        gif,
        { type: "image", attrs: { id: "upload-4", src: "upload-4", title: null, alt: "Chart" } },
      ]);

      const result = yield* transformForPeer({ content, type: "posts", copies: NO_COPIES, scope });

      expect(result).toEqual(
        documentNode([
          paragraphNode([textNode("Shipped.")]),
          gif,
          paragraphNode([textNode("Chart")]),
        ]),
      );
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("carries tables and live embeds natively, pointing moments in cells at copies", () =>
    Effect.gen(function* () {
      const moment = (assetId: string) => ({
        type: "videoMoment",
        attrs: { assetId, timeMs: 12_000, label: "Intro" },
      });
      const table = (owner: JSONContent, at: JSONContent) => ({
        type: "table",
        content: [
          tableRow(
            tableCell("tableHeader", [textNode("Owner")]),
            tableCell("tableHeader", [textNode("Moment")]),
          ),
          tableRow(tableCell("tableCell", [owner]), tableCell("tableCell", [at])),
        ],
      });
      const embed = {
        type: "referenceBlock",
        attrs: { ...parseReferenceUrl(YOUTUBE_URL, { appOrigins: [] }), title: "Launch demo" },
      };
      const copies = {
        ...NO_COPIES,
        targets: HashMap.make(["upload-3", "copy3"]),
        owned: HashSet.make("copy3"),
      };

      const result = yield* transformForPeer({
        content: documentNode([
          table(personMentionNode("member-1", "Ada"), moment("upload-3")),
          embed,
        ]),
        type: "posts",
        copies,
        scope,
      });

      expect(result).toEqual(documentNode([table(textNode("@Ada"), moment("copy3")), embed]));
    }).pipe(Effect.provide(NO_DATABASE)),
  );

  it.effect("turns voice memos into a text stand-in with the headline, never a peer upload", () =>
    Effect.gen(function* () {
      const content = documentNode([
        paragraphNode([textNode("Listen")]),
        voiceMemoNode(memoAttrs("upload-ready")),
        voiceMemoNode(memoAttrs("upload-pending")),
        { type: "voiceMemo", attrs: { id: "upload-broken", mimeType: "video/mp4" } },
      ]);
      const copies = {
        ...NO_COPIES,
        targets: HashMap.make(["upload-ready", "copy-ready"]),
        owned: HashSet.make("copy-ready"),
      };

      const result = yield* transformForPeer({ content, type: "comments", copies, scope }).pipe(
        Effect.provide(
          memoRows([
            {
              fileUploadId: "upload-ready",
              status: "ready",
              summary: {
                version: 1,
                headline: "Pricing floor for Acme",
                gist: "The floor stays at forty.",
                topics: [],
                items: [],
              },
            },
            { fileUploadId: "upload-pending", status: "transcribing", summary: null },
          ]),
        ),
      );

      expect(result).toEqual(
        documentNode([
          paragraphNode([textNode("Listen")]),
          paragraphNode([textNode("Voice memo (1:42) · Pricing floor for Acme")]),
          paragraphNode([textNode("Voice memo (1:42)")]),
        ]),
      );
      expect(JSON.stringify(result)).not.toMatch(/voiceMemo|upload-|copy-ready/u);
    }),
  );

  it.effect("falls back to a plain-text document without the hidden titles", () =>
    Effect.gen(function* () {
      const content = documentNode([
        paragraphNode([textNode("Loose "), postMention("post-private", "Acquisition shortlist")]),
        { type: "bulletList", content: [textNode("not a list item")] },
      ]);

      const result = yield* transformForPeer({
        content,
        type: "comments",
        copies: NO_COPIES,
        scope,
      });

      expect(result.type).toBe("doc");
      expect(JSON.stringify(result)).not.toContain("bulletList");
      expect(JSON.stringify(result)).not.toContain("Acquisition");
    }).pipe(Effect.provide(NO_DATABASE)),
  );
});

describe("contentHash", () => {
  it("ignores key order and tracks content", () => {
    const first = { type: "doc", content: [{ type: "paragraph", attrs: { a: 1, b: 2 } }] };
    const reordered = { content: [{ attrs: { b: 2, a: 1 }, type: "paragraph" }], type: "doc" };

    expect(contentHash(first)).toBe(contentHash(reordered));
    expect(contentHash(first)).not.toBe(contentHash({ ...first, type: "other" }));
  });
});
