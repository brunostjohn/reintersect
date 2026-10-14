import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  createTextAnchor,
  getQuoteNodes,
  makeVideoQuoteNode,
  projectAnchorText,
  type QuoteSource,
  quoteContentBlocks,
  quoteNode,
  type TextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runTransaction } from "#__test__/index";
import { validateQuotes } from "#mutations/server/quoteValidation";

const SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
};

const tableCell = (text: string) => ({
  type: "tableCell",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const REVENUE_ROW = { type: "tableRow", content: [tableCell("Revenue"), tableCell("10")] };

const TABLE_SOURCE_BODY = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Numbers" }] },
    {
      type: "table",
      content: [{ type: "tableRow", content: [tableCell("Metric"), tableCell("Q1")] }, REVENUE_ROW],
    },
  ],
};

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "The quick ",
  suffix: " jumps\n",
  start: 10,
};

const quotingDocument = (
  source: QuoteSource,
  quotedText: string,
  anchor: TextAnchor = BROWN_FOX_ANCHOR,
) => ({
  type: "doc",
  content: [
    quoteNode({
      source,
      anchor,
      content: [{ type: "paragraph", content: [{ type: "text", text: quotedText }] }],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const DRIFTED_BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "Retry uploads build The quick ",
  suffix: " jumps",
  start: 38,
};

const REPEATED_SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "brown fox, or brown fox" }] }],
};

const CUE_TEXT = "We lose most people on the second screen.";

const videoQuotingDocument = (fileUploadId: string, text: string) => ({
  type: "doc",
  content: [
    makeVideoQuoteNode({ assetId: fileUploadId, timeMs: 42_000, label: "Demo", text }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const seedTranscribedVideo = Effect.fn("seedTranscribedVideo")(function* (postId: string) {
  const db = yield* PrismaService;
  const fileUploadId = createId();

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
      uploadLocation: "Post",
      locationId: postId,
    },
  });
  yield* db.videoAsset.create({
    data: { fileUploadId, orgId: REINTERSECT_ORG_ID, durationMs: 60_000, status: "Ready" },
  });
  yield* db.videoAssetTranscriptCue.create({
    data: { fileUploadId, seq: 0, startMs: 41_500, endMs: 44_000, text: CUE_TEXT },
  });

  return fileUploadId;
});

const unreadableVideoQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a moment in a video you can read",
});

const unmatchedTranscript = new InvalidArgumentException({
  argumentName: "content",
  message: "Quoted text must match the transcript at that moment",
});

const validateWithPrisma = Effect.fn("validateWithPrisma")(function* (
  options: Parameters<typeof validateQuotes>[0],
) {
  const db = yield* PrismaService;

  return yield* runTransaction(
    validateQuotes(options).pipe(Effect.provideService(PrismaService, db)),
  );
});

const seedSourceBody = Effect.fn("seedSourceBody")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: testPostId(0) },
    data: { content: SOURCE_BODY },
  });
});

const changedQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "The quoted text has changed. Select it again.",
});

const unreadableQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a conversation you can read",
});

describe("quoteValidation.validate", () => {
  it.effect(
    "counts zero quotes in plain content",
    Effect.fn(
      function* () {
        const { count } = yield* validateWithPrisma({ content: SOURCE_BODY, ctx: BRUNO_CTX });

        expect(count).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of the post body with case and whitespace differences",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "  Brown   FOX "),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a drifted client start and rewrites the anchor from the source projection",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const input = quotingDocument(
          { kind: "post", id: testPostId(0) },
          "brown fox",
          DRIFTED_BROWN_FOX_ANCHOR,
        );
        const { count, content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });

        expect(count).toBe(1);
        expect(getQuoteNodes(content)[0]?.attrs?.anchor).toEqual(BROWN_FOX_ANCHOR);
        expect(content.content?.[1]).toBe(input.content[1]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "returns the same content when the client anchor is already canonical",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const input = quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox");
        const { content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });

        expect(content).toBe(input);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a repeated phrase whose hint is equidistant from two occurrences",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(0) },
          data: { content: REPEATED_SOURCE_BODY },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox", {
            exact: "brown fox",
            prefix: "zz",
            suffix: "zz",
            start: 7,
          }),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote spanning two cells of a table row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(0) },
          data: { content: TABLE_SOURCE_BODY },
        });

        const sourceText = projectAnchorText(TABLE_SOURCE_BODY);
        const start = sourceText.indexOf("Revenue");
        const { count } = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "post", id: testPostId(0) },
                anchor: createTextAnchor({
                  text: sourceText,
                  start,
                  end: start + "Revenue\n10".length,
                }),
                content: quoteContentBlocks([{ type: "table", content: [REVENUE_ROW] }]),
              }),
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote whose text was altered",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown wolf"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote whose anchor no longer resolves in the source",
    Effect.fn(
      function* () {
        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of a post the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          data: { content: SOURCE_BODY },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument(
            { kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
            "brown fox",
          ),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of a readable reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: SOURCE_BODY,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: reply.id }, "brown fox"),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of a reply the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            content: SOURCE_BODY,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: reply.id }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of an unfiled chat message in a circle the member belongs to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const message = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: FRENS_TEAM_ID,
            content: SOURCE_BODY,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: message.id }, "brown fox"),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of an unfiled chat message in a circle the member is not in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const message = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: FABIA_TEAM_ID,
            content: SOURCE_BODY,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: message.id }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of the transcript line at a moment of a readable video",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(testPostId(0));

        const { count } = yield* validateWithPrisma({
          content: videoQuotingDocument(
            fileUploadId,
            "  we lose MOST people on the second screen. ",
          ),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a video quote whose text differs from the transcript",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(testPostId(0));

        const result = yield* validateWithPrisma({
          content: videoQuotingDocument(fileUploadId, "Everyone loves the second screen."),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatchedTranscript))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a video quote of an upload the member cannot read",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        const result = yield* validateWithPrisma({
          content: videoQuotingDocument(fileUploadId, CUE_TEXT),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableVideoQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "skips an unchanged video quote already in the stored content",
    Effect.fn(
      function* () {
        const content = videoQuotingDocument(createId(), CUE_TEXT);

        const { count } = yield* validateWithPrisma({
          content,
          ctx: BRUNO_CTX,
          storedContent: content,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote containing an image",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "post", id: testPostId(0) },
                anchor: BROWN_FOX_ANCHOR,
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "brown fox" }] },
                  { type: "image", attrs: { id: createId(), title: "photo.png", src: null } },
                ],
              }),
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quotes cannot contain files or images",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects undecodable quote attributes",
    Effect.fn(
      function* () {
        const result = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [{ type: "quote", attrs: { source: null }, content: [] }],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quote attributes are invalid",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
