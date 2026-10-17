import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { getQuoteNodes, quoteNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { postServerMutators } from "#mutations/server/post";

const EVENT_TEST_TIME = Date.now();

const TEST_POST_ID = "test-post-a1b2c3d4";

const TITLE = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test Post" }] }],
};

const SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
};

const ALTERED_SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The slow red fox jumps" }] }],
};

const BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "The quick ",
  suffix: " jumps\n",
  start: 10,
};

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const changedQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "The quoted text has changed. Select it again.",
});

const sourceQuote = (quoted: readonly JSONContent[], anchor = BROWN_FOX_ANCHOR) =>
  quoteNode({ source: { kind: "post", id: testPostId(0) }, anchor, content: quoted });

const quotingDocument = (quoted: readonly JSONContent[], anchor = BROWN_FOX_ANCHOR) => ({
  type: "doc",
  content: [
    sourceQuote(quoted, anchor),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const quotedParagraph = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const seedSourceBody = Effect.fn("seedSourceBody")(function* (content: JSONContent = SOURCE_BODY) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({ where: { id: testPostId(0) }, data: { content } });
});

const createPost = (content: JSONContent) =>
  runMutator(postServerMutators.create, {
    args: {
      createdAt: EVENT_TEST_TIME,
      eventId: createUlid(EVENT_TEST_TIME),
      id: TEST_POST_ID,
      title: TITLE,
      content,
      teamSlug: "frens",
    },
    ctx: BRUNO_CTX,
  });

const editCreatedPost = (quote: JSONContent) =>
  runMutator(postServerMutators.edit, {
    args: {
      id: TEST_POST_ID,
      title: TITLE,
      content: { type: "doc", content: [quote, quotedParagraph("Agreed, typo fixed")] },
    },
    ctx: BRUNO_CTX,
  });

const findCreatedPost = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } });
});

describe("[zero.server] post quotes", () => {
  it.effect(
    "creates a post quoting another readable post and captures quote_count",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* seedSourceBody();
        yield* createPost(quotingDocument([quotedParagraph("brown fox")]));

        const events = yield* posthog.getCapturedEvents;

        expect(events.find((event) => event.event === "message_board_post_created")).toMatchObject({
          properties: { post_id: TEST_POST_ID, quote_count: 1 },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "persists the canonical anchor when the client start drifted",
    Effect.fn(
      function* () {
        yield* seedSourceBody();
        yield* createPost(
          quotingDocument([quotedParagraph("brown fox")], {
            exact: "brown fox",
            prefix: "Retry uploads build The quick ",
            suffix: " jumps",
            start: 38,
          }),
        );

        const post = yield* findCreatedPost;

        expect(getQuoteNodes(post?.content as JSONContent)[0]?.attrs?.anchor).toEqual(
          BROWN_FOX_ANCHOR,
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures quote_count 0 for a post without quotes",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* createPost(SOURCE_BODY);

        const events = yield* posthog.getCapturedEvents;

        expect(events.find((event) => event.event === "message_board_post_created")).toMatchObject({
          properties: { post_id: TEST_POST_ID, quote_count: 0 },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a post whose quoted text was altered and inserts nothing",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* createPost(quotingDocument([quotedParagraph("brown wolf")])).pipe(
          Effect.exit,
        );

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
        expect(yield* findCreatedPost).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote containing an image and inserts nothing",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* createPost(
          quotingDocument([
            quotedParagraph("brown fox"),
            { type: "image", attrs: { id: createId(), title: "photo.png", src: null } },
          ]),
        ).pipe(Effect.exit);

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
        expect(yield* findCreatedPost).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an edit that adds an altered quote",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: TITLE,
            content: quotingDocument([quotedParagraph("brown wolf")]),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps an untouched quote on edit after its source text changed",
    Effect.fn(
      function* () {
        yield* seedSourceBody();
        yield* createPost(quotingDocument([quotedParagraph("brown fox")]));
        yield* seedSourceBody(ALTERED_SOURCE_BODY);

        const result = yield* editCreatedPost(sourceQuote([quotedParagraph("brown fox")])).pipe(
          Effect.exit,
        );

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an edit that modifies a quote whose source text changed",
    Effect.fn(
      function* () {
        yield* seedSourceBody();
        yield* createPost(quotingDocument([quotedParagraph("brown fox")]));
        yield* seedSourceBody(ALTERED_SOURCE_BODY);

        const contentChanged = yield* editCreatedPost(
          sourceQuote([quotedParagraph("brown fox.")]),
        ).pipe(Effect.exit);
        const anchorChanged = yield* editCreatedPost(
          sourceQuote([quotedParagraph("brown fox")], { ...BROWN_FOX_ANCHOR, start: 11 }),
        ).pipe(Effect.exit);

        expect(Equal.equals(contentChanged, Exit.fail(changedQuote))).toBe(true);
        expect(Equal.equals(anchorChanged, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
