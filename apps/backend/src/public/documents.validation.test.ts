import type {
  ReintersectApiPrincipal,
  ReintersectDocument,
  ReintersectJsonObject,
} from "@reintersect/api";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TABLE_MAX_COLUMNS } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { prepareReplyDocument } from "#public/documents";

const principal = {
  access: "readWrite",
  apiKeyId: "test-api-key",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} satisfies ReintersectApiPrincipal;

const mentionDocument = (attributes: ReintersectJsonObject) =>
  ({
    content: [
      {
        content: [{ attrs: attributes, type: "mention" }],
        type: "paragraph",
      },
    ],
    type: "doc",
  }) satisfies ReintersectDocument;

const oversizedTable: ReintersectDocument = {
  content: [
    {
      content: [
        {
          content: Array.from({ length: TABLE_MAX_COLUMNS + 1 }, () => ({
            content: [{ content: [{ text: "cell", type: "text" }], type: "paragraph" }],
            type: "tableCell",
          })),
          type: "tableRow",
        },
      ],
      type: "table",
    },
  ],
  type: "doc",
};

const TestLayer = createServerTestLayer({ seed: true });

describe("public reply document validation", () => {
  it.effect("enriches person and conversation IDs with canonical trusted metadata", () =>
    Effect.gen(function* () {
      const document: ReintersectDocument = {
        content: [
          {
            content: [
              {
                attrs: {
                  contextLabel: "forged",
                  emoji: "forged",
                  id: BRUNO_MEMBER_ID,
                  itemType: "person",
                  text: "forged",
                },
                type: "mention",
              },
              {
                attrs: {
                  contextLabel: "forged",
                  emoji: "forged",
                  id: ALL_HANDS_DISCUSSION_POST_ID,
                  itemType: "conversation",
                  text: "forged",
                },
                type: "mention",
              },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      };

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared.document).toEqual({
        content: [
          {
            content: [
              {
                attrs: {
                  contextLabel: null,
                  emoji: null,
                  id: BRUNO_MEMBER_ID,
                  itemType: "person",
                  text: "Bruno St John",
                },
                type: "mention",
              },
              {
                attrs: {
                  contextLabel: "All Hands",
                  emoji: "👩‍💻",
                  id: ALL_HANDS_DISCUSSION_POST_ID,
                  itemType: "post",
                  text: "Chungus Discussion Thread",
                },
                type: "mention",
              },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("conceals every unavailable ID mention behind the semantic reference error", () =>
    Effect.gen(function* () {
      const references = [
        { id: "missing-person", type: "person" },
        { id: AUSTIN_TEAM_ID, type: "circle" },
        { id: "mentions-austin-only-search-ranking", type: "conversation" },
      ] as const;

      const errors = yield* Effect.forEach(references, ({ id, type }) =>
        prepareReplyDocument(mentionDocument({ id, itemType: type }), { principal }).pipe(
          Effect.flip,
        ),
      );

      expect(errors).toEqual([
        expect.objectContaining({
          _tag: "ReintersectApiMentionUnavailableError",
          mentionId: "missing-person",
          mentionType: "person",
          path: ["content", "content", 0, "content", 0],
        }),
        expect.objectContaining({
          _tag: "ReintersectApiMentionUnavailableError",
          mentionId: AUSTIN_TEAM_ID,
          mentionType: "circle",
          path: ["content", "content", 0, "content", 0],
        }),
        expect.objectContaining({
          _tag: "ReintersectApiMentionUnavailableError",
          mentionId: "mentions-austin-only-search-ranking",
          mentionType: "conversation",
          path: ["content", "content", 0, "content", 0],
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns precise semantic document errors before persistence", () =>
    Effect.gen(function* () {
      const cases: ReadonlyArray<{
        readonly document: ReintersectDocument;
        readonly expected: Readonly<Record<string, unknown>>;
        readonly name: string;
      }> = [
        {
          document: { content: [], type: "doc" },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content"],
            reason: "empty",
          },
          name: "empty document",
        },
        {
          document: { content: [{ attrs: { name: "joy" }, type: "emoji" }], type: "doc" },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content"],
            reason: "invalid-structure",
          },
          name: "invalid root structure",
        },
        {
          document: {
            content: [
              {
                content: [{ attrs: { name: "not-an-emoji" }, type: "emoji" }],
                type: "paragraph",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidEmojiNameError",
            name: "not-an-emoji",
            path: ["content", "content", 0, "content", 0, "attrs", "name"],
          },
          name: "invalid emoji",
        },
        {
          document: {
            content: [
              {
                content: [{ attrs: { id: "emoji-1", name: "party" }, type: "customEmoji" }],
                type: "paragraph",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidEmojiNameError",
            name: "party",
            path: ["content", "content", 0, "content", 0, "attrs", "id"],
          },
          name: "custom emoji outside the workspace",
        },
        {
          document: {
            content: [
              { content: [{ text: "Status", type: "text" }], type: "paragraph" },
              { attrs: { id: "run-1", kind: "run" }, type: "agentBlock" },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content", "content", 1],
            reason: "unsupported",
          },
          name: "agent block",
        },
        {
          document: {
            content: [{ attrs: { id: "upload-1" }, type: "imagePlaceholder" }],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content", "content", 0],
            reason: "unsupported",
          },
          name: "upload placeholder",
        },
        {
          document: oversizedTable,
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            message: `Tables can have at most ${TABLE_MAX_COLUMNS} columns`,
            path: ["content", "content", 0],
            reason: "invalid-structure",
          },
          name: "oversized table",
        },
        {
          document: {
            content: [
              {
                attrs: { source: { id: ALL_HANDS_DISCUSSION_POST_ID, kind: "post" } },
                content: [{ content: [{ text: "Quoted", type: "text" }], type: "paragraph" }],
                type: "quote",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            message: "A quote needs text alongside it.",
            path: ["content", "content", 0],
            reason: "invalid-structure",
          },
          name: "quote without text",
        },
        {
          document: {
            content: [
              { content: [{ text: "See this", type: "text" }], type: "paragraph" },
              {
                attrs: { source: { kind: "post" } },
                content: [{ content: [{ text: "Quoted", type: "text" }], type: "paragraph" }],
                type: "quote",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content", "content", 1, "attrs"],
            reason: "invalid-attributes",
          },
          name: "quote with invalid attributes",
        },
        {
          document: {
            content: [
              {
                content: [
                  {
                    marks: [{ attrs: { href: "javascript:alert(1)" }, type: "link" }],
                    text: "unsafe",
                    type: "text",
                  },
                ],
                type: "paragraph",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiUnsafeLinkError",
            href: "javascript:alert(1)",
            path: ["content", "content", 0, "content", 0, "marks", 0, "attrs", "href"],
          },
          name: "unsafe link",
        },
        {
          document: {
            content: [
              {
                content: [
                  {
                    marks: [{ attrs: { href: " javascript:alert(1) " }, type: "link" }],
                    text: "unsafe",
                    type: "text",
                  },
                ],
                type: "paragraph",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiUnsafeLinkError",
            href: " javascript:alert(1) ",
            path: ["content", "content", 0, "content", 0, "marks", 0, "attrs", "href"],
          },
          name: "unsafe link with surrounding whitespace",
        },
        {
          document: {
            content: [
              {
                content: [
                  {
                    marks: [{ attrs: { href: "" }, type: "link" }],
                    text: "blank",
                    type: "text",
                  },
                ],
                type: "paragraph",
              },
            ],
            type: "doc",
          },
          expected: {
            _tag: "ReintersectApiInvalidDocumentError",
            path: ["content", "content", 0, "content", 0, "marks", 0, "attrs", "href"],
            reason: "invalid-attributes",
          },
          name: "blank link",
        },
        {
          document: { content: [{ attrs: { id: "" }, type: "image" }], type: "doc" },
          expected: {
            _tag: "ReintersectApiInvalidAssetReferenceError",
            assetId: "",
            path: ["content", "content", 0, "attrs", "id"],
            reason: "missing",
          },
          name: "blank asset ID",
        },
      ];

      yield* Effect.forEach(
        cases,
        ({ document, expected, name }) =>
          prepareReplyDocument(document, { principal }).pipe(
            Effect.flip,
            Effect.tap((error) =>
              Effect.forEach(
                Object.entries(expected),
                ([field, value]) =>
                  Effect.sync(() =>
                    expect(Reflect.get(error, field), `${name}.${field}`).toEqual(value),
                  ),
                { discard: true },
              ),
            ),
          ),
        { discard: true },
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("accepts a workspace custom emoji and trusts its stored name", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const emoji = yield* db.customEmoji.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          name: "shipit",
          activeName: "shipit",
          image: "emoji/shipit.png",
        },
        select: { id: true },
      });
      const prepared = yield* prepareReplyDocument(
        {
          content: [
            {
              content: [
                { text: "Done ", type: "text" },
                { attrs: { id: emoji.id, name: "forged" }, type: "customEmoji" },
              ],
              type: "paragraph",
            },
          ],
          type: "doc",
        },
        { principal },
      );

      expect(prepared.document).toEqual({
        content: [
          {
            content: [
              { text: "Done ", type: "text" },
              { attrs: { id: emoji.id, name: "shipit" }, type: "customEmoji" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("accepts a standard emoji node", () =>
    Effect.gen(function* () {
      const document: ReintersectDocument = {
        content: [
          {
            content: [
              { text: "nice ", type: "text" },
              { attrs: { name: "joy" }, type: "emoji" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      };

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared.document).toEqual(document);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("collects unique asset references and overwrites untrusted metadata", () =>
    Effect.gen(function* () {
      const file = yield* createFileUpload({
        fileName: "trusted-notes.txt",
        fileSize: 42,
        mimeType: "text/plain",
      });
      const image = yield* createFileUpload({
        fileName: "trusted-diagram.png",
        fileSize: 128,
        mimeType: "image/png",
      });
      const document: ReintersectDocument = {
        content: [
          { content: [{ text: "Assets", type: "text" }], type: "paragraph" },
          {
            attrs: {
              file: "forged",
              id: file.id,
              size: 12,
              title: "forged.txt",
              type: "application/pdf",
            },
            type: "file",
          },
          {
            attrs: {
              alt: "Diagram",
              blurhash: "forged",
              height: 999,
              id: image.id,
              src: "https://attacker.example/image.png",
              title: "forged.png",
              width: 999,
            },
            type: "image",
          },
          {
            attrs: {
              id: file.id,
              size: 12,
              title: "forged-again.txt",
              type: "application/pdf",
            },
            type: "file",
          },
        ],
        type: "doc",
      };

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared.document).toEqual({
        content: [
          { content: [{ text: "Assets", type: "text" }], type: "paragraph" },
          {
            attrs: {
              file: null,
              id: file.id,
              size: 42,
              title: "trusted-notes.txt",
              type: "text/plain",
            },
            type: "file",
          },
          {
            attrs: {
              alt: "Diagram",
              blurhash: null,
              height: null,
              id: image.id,
              src: image.id,
              title: "trusted-diagram.png",
              width: null,
            },
            type: "image",
          },
          {
            attrs: {
              file: null,
              id: file.id,
              size: 42,
              title: "trusted-notes.txt",
              type: "text/plain",
            },
            type: "file",
          },
        ],
        type: "doc",
      });
      expect(prepared.assetIds).toHaveLength(2);
      expect(prepared.assetIds).toEqual(expect.arrayContaining([file.id, image.id]));
    }).pipe(Effect.provide(TestLayer)),
  );
});
