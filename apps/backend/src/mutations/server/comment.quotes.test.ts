import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { type QuoteSource, quoteNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const EVENT_TEST_TIME = Date.now();

const SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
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

const unreadableQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a conversation you can read",
});

const sourceQuote = (source: QuoteSource, quotedText: string) =>
  quoteNode({
    source,
    anchor: BROWN_FOX_ANCHOR,
    content: [{ type: "paragraph", content: [{ type: "text", text: quotedText }] }],
  });

const quotingDocument = (source: QuoteSource, quotedText: string) => ({
  type: "doc",
  content: [
    sourceQuote(source, quotedText),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const seedSourceBody = Effect.fn("seedSourceBody")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: testPostId(0) },
    data: { content: SOURCE_BODY },
  });
});

const createReply = (id: string, content: JSONContent) =>
  runMutator(commentServerMutators.create, {
    args: {
      createdAt: EVENT_TEST_TIME,
      eventId: createUlid(EVENT_TEST_TIME),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      id,
      postId: testPostId(0),
      content,
    },
    ctx: BRUNO_CTX,
  });

const editReply = (id: string, quotes: readonly JSONContent[]) =>
  runMutator(commentServerMutators.edit, {
    args: {
      id,
      content: {
        type: "doc",
        content: [...quotes, { type: "paragraph", content: [{ type: "text", text: "Agreed!" }] }],
      },
    },
    ctx: BRUNO_CTX,
  });

describe("[zero.server] comment quotes", () => {
  it.effect(
    "creates a reply quoting the post body and captures quote_count",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;
        const id = createId();

        yield* seedSourceBody();
        yield* createReply(id, quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox"));

        const events = yield* posthog.getCapturedEvents;

        expect(
          events.find((event) => event.event === "message_board_post_comment_created"),
        ).toMatchObject({ properties: { comment_id: id, quote_count: 1 } });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures quote_count 0 for a reply without quotes",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* createReply(createId(), SOURCE_BODY);

        const events = yield* posthog.getCapturedEvents;

        expect(
          events.find((event) => event.event === "message_board_post_comment_created"),
        ).toMatchObject({ properties: { quote_count: 0 } });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a reply whose quoted text was altered and inserts nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* seedSourceBody();

        const result = yield* createReply(
          id,
          quotingDocument({ kind: "post", id: testPostId(0) }, "brown wolf"),
        ).pipe(Effect.exit);

        const comment = yield* db.teamMessageBoardPostComment.findUnique({ where: { id } });

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
        expect(comment).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "creates a reply quoting a post in another readable conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(1) },
          data: { content: SOURCE_BODY },
        });
        yield* createReply(id, quotingDocument({ kind: "post", id: testPostId(1) }, "brown fox"));

        const events = yield* posthog.getCapturedEvents;

        expect(
          events.find((event) => event.event === "message_board_post_comment_created"),
        ).toMatchObject({ properties: { comment_id: id, quote_count: 1 } });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a reply quoting a post the member cannot read and inserts nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* db.teamMessageBoardPost.update({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          data: { content: SOURCE_BODY },
        });

        const result = yield* createReply(
          id,
          quotingDocument({ kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID }, "brown fox"),
        ).pipe(Effect.exit);

        const comment = yield* db.teamMessageBoardPostComment.findUnique({ where: { id } });

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
        expect(comment).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "creates a reply quoting another reply in the same post",
    Effect.fn(
      function* () {
        const sourceId = createId();
        const quotingId = createId();

        yield* createReply(sourceId, SOURCE_BODY);

        const result = yield* createReply(
          quotingId,
          quotingDocument({ kind: "reply", id: sourceId }, "brown fox"),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an edit whose quoted text was altered",
    Effect.fn(
      function* () {
        const id = createId();

        yield* seedSourceBody();
        yield* createReply(id, SOURCE_BODY);

        const result = yield* runMutator(commentServerMutators.edit, {
          args: {
            id,
            content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown wolf"),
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
    "keeps an untouched quote on edit after its source reply was deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sourceId = createId();
        const quotingId = createId();

        yield* createReply(sourceId, SOURCE_BODY);
        yield* createReply(
          quotingId,
          quotingDocument({ kind: "reply", id: sourceId }, "brown fox"),
        );
        yield* db.teamMessageBoardPostComment.delete({ where: { id: sourceId } });

        const result = yield* editReply(quotingId, [
          sourceQuote({ kind: "reply", id: sourceId }, "brown fox"),
        ]).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an edit adding an unreadable quote beside an untouched one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sourceId = createId();
        const quotingId = createId();

        yield* db.teamMessageBoardPost.update({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          data: { content: SOURCE_BODY },
        });
        yield* createReply(sourceId, SOURCE_BODY);
        yield* createReply(
          quotingId,
          quotingDocument({ kind: "reply", id: sourceId }, "brown fox"),
        );

        const result = yield* editReply(quotingId, [
          sourceQuote({ kind: "reply", id: sourceId }, "brown fox"),
          sourceQuote({ kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID }, "brown fox"),
        ]).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
