import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService, testPostId } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  documentNode,
  makePollNode,
  quoteNode,
  textDocument,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { messageServerMutators } from "#mutations/server/message";
import { postServerMutators } from "#mutations/server/post";

const TEST_POST_ID = "test-post-a1b2c3d4";

const TITLE = textDocument("Test Post");

const SOURCE_BODY = textDocument("The quick brown fox jumps");

const UNKNOWN_NODE = documentNode([
  textParagraphNode("Before the widget"),
  { type: "futureWidget", attrs: { anything: true } },
]);

const tableCell = (type: "tableHeader" | "tableCell", text: string): JSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [textParagraphNode(text)],
});

const TABLE: JSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [tableCell("tableHeader", "Metric"), tableCell("tableHeader", "Q1")],
    },
    {
      type: "tableRow",
      content: [tableCell("tableCell", "Revenue"), tableCell("tableCell", "10")],
    },
  ],
};

const QUOTE = quoteNode({
  source: { kind: "post", id: testPostId(0) },
  anchor: { exact: "brown fox", prefix: "The quick ", suffix: " jumps\n", start: 10 },
  content: [textParagraphNode("brown fox")],
});

const richDocument = () =>
  documentNode([
    textParagraphNode("The numbers"),
    TABLE,
    QUOTE,
    makePollNode({
      id: createId(),
      question: "When should we ship?",
      options: [
        { id: createId(), label: "Monday" },
        { id: createId(), label: "Tuesday" },
      ],
      allowMultiple: false,
      closesAt: null,
      published: false,
    }),
  ]);

const unsupported = (argumentName: "content" | "title") =>
  Exit.fail(
    new InvalidArgumentException({
      argumentName,
      message: "Remove unsupported content and try again",
    }),
  );

const createPost = (content: JSONContent) => {
  const createdAt = Date.now();

  return runMutator(postServerMutators.create, {
    args: {
      createdAt,
      eventId: createUlid(createdAt),
      id: TEST_POST_ID,
      title: TITLE,
      content,
      teamSlug: "frens",
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const editPost = (title: JSONContent, content: JSONContent) =>
  runMutator(postServerMutators.edit, {
    args: { id: testPostId(0), title, content },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);

const createReply = (id: string, content: JSONContent) => {
  const createdAt = Date.now();

  return runMutator(commentServerMutators.create, {
    args: {
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      id,
      postId: testPostId(0),
      content,
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const sendMessage = (id: string, content: JSONContent) =>
  runMutator(messageServerMutators.create, {
    args: {
      id,
      content,
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);

const seedSourceBody = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: testPostId(0) },
    data: { content: SOURCE_BODY },
  });
});

describe("[zero.server] member document validation", () => {
  it.effect(
    "post.create rejects an unknown node and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* createPost(UNKNOWN_NODE);

        expect(result).toStrictEqual(unsupported("content"));
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "post.edit rejects an unknown node in the title or content and leaves the post unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });
        const inTitle = yield* editPost(UNKNOWN_NODE, validParagraphContent);
        const inContent = yield* editPost(TITLE, UNKNOWN_NODE);
        const after = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });

        expect(inTitle).toStrictEqual(unsupported("title"));
        expect(inContent).toStrictEqual(unsupported("content"));
        expect(after.title).toEqual(before.title);
        expect(after.content).toEqual(before.content);
        expect(after.editedAt).toEqual(before.editedAt);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "comment.create and comment.edit reject an unknown node and write nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const createdId = createId();
        const existing = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });

        const created = yield* createReply(createdId, UNKNOWN_NODE);
        const edited = yield* runMutator(commentServerMutators.edit, {
          args: { id: existing.id, content: UNKNOWN_NODE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: existing.id },
        });

        expect(created).toStrictEqual(unsupported("content"));
        expect(edited).toStrictEqual(unsupported("content"));
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: createdId } }),
        ).toBeNull();
        expect(stored.content).toEqual(validParagraphContent);
        expect(stored.editedAt).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "message.create and message.edit reject an unknown node and write nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const rejectedId = createId();
        const sentId = createId();

        const created = yield* sendMessage(rejectedId, UNKNOWN_NODE);
        const sent = yield* sendMessage(sentId, validParagraphContent);
        const edited = yield* runMutator(messageServerMutators.edit, {
          args: { id: sentId, content: UNKNOWN_NODE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: sentId } });

        expect(created).toStrictEqual(unsupported("content"));
        expect(sent).toStrictEqual(Exit.succeed(undefined));
        expect(edited).toStrictEqual(unsupported("content"));
        expect(yield* db.memberChatMessage.findUnique({ where: { id: rejectedId } })).toBeNull();
        expect(stored.content).toEqual(validParagraphContent);
        expect(stored.editedAt).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores posts and replies with tables, quotes and polls",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const replyId = createId();

        yield* seedSourceBody;

        const post = yield* createPost(richDocument());
        const reply = yield* createReply(replyId, richDocument());
        const storedPost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: TEST_POST_ID },
        });
        const storedReply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: replyId },
        });

        expect(post).toStrictEqual(Exit.succeed(undefined));
        expect(reply).toStrictEqual(Exit.succeed(undefined));
        expect(storedPost.content).toMatchObject({
          content: [{}, TABLE, QUOTE, { type: "poll", attrs: { published: true } }],
        });
        expect(storedReply.content).toMatchObject({
          content: [{}, TABLE, QUOTE, { type: "poll", attrs: { published: true } }],
        });
        expect(yield* db.poll.count({ where: { postId: TEST_POST_ID } })).toBe(1);
        expect(yield* db.poll.count({ where: { commentId: replyId } })).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
