import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService, testPostId } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  documentNode,
  makePollNode,
  paragraphNode,
  quoteNode,
  textDocument,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  createContentWithPersonMention,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { commentClientMutators, messageClientMutators, postClientMutators } from "#mutations/index";

const TITLE = textDocument("Member document validation");

const UNKNOWN_NODE = documentNode([
  textParagraphNode("Before the widget"),
  { type: "futureWidget", attrs: { anything: true } },
]);

const UNKNOWN_MARK = documentNode([
  paragraphNode([textNode("Highlighted", [{ type: "highlight" }])]),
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
  source: { kind: "post", id: testPostId(1) },
  anchor: { exact: "test post", prefix: "This is a ", suffix: " 2", start: 10 },
  content: [textParagraphNode("test post")],
});

const pollNode = () =>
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
  });

const richDocument = () =>
  documentNode([textParagraphNode("The numbers"), TABLE, QUOTE, pollNode()]);

const unsupported = (argumentName: "content" | "title") =>
  Exit.fail(
    new InvalidArgumentException({
      argumentName,
      message: "Remove unsupported content and try again",
    }),
  );

interface CreatePostOptions {
  id: string;
  title?: JSONContent;
  content: JSONContent;
}

const createPost = ({ id, title = TITLE, content }: CreatePostOptions) => {
  const createdAt = Date.now();

  return runMutator(postClientMutators.create, {
    args: { id, title, content, teamSlug: "frens", createdAt, eventId: createUlid(createdAt) },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const createReply = (id: string, content: JSONContent) => {
  const createdAt = Date.now();

  return runMutator(commentClientMutators.create, {
    args: {
      id,
      postId: testPostId(0),
      content,
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const sendMessage = (id: string, content: JSONContent) =>
  runMutator(messageClientMutators.create, {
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

const seedReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: { postId: testPostId(0), authorId: BRUNO_MEMBER_ID, content: validParagraphContent },
  });
});

describe("[zero.client] member document validation", () => {
  it.effect(
    "post.create rejects an unknown node in the content or title and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const contentPostId = createId();
        const titlePostId = createId();

        const inContent = yield* createPost({ id: contentPostId, content: UNKNOWN_NODE });
        const inTitle = yield* createPost({
          id: titlePostId,
          title: UNKNOWN_NODE,
          content: validParagraphContent,
        });

        expect(inContent).toStrictEqual(unsupported("content"));
        expect(inTitle).toStrictEqual(unsupported("title"));
        expect(
          yield* db.teamMessageBoardPost.count({
            where: { id: { in: [contentPostId, titlePostId] } },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "post.edit rejects an unknown node and leaves the post unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });
        const result = yield* runMutator(postClientMutators.edit, {
          args: { id: testPostId(0), title: TITLE, content: UNKNOWN_NODE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const after = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });

        expect(result).toStrictEqual(unsupported("content"));
        expect(after.content).toEqual(before.content);
        expect(after.editedAt).toEqual(before.editedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each<readonly [string, JSONContent]>([
    ["an unknown node", UNKNOWN_NODE],
    ["an unknown mark", UNKNOWN_MARK],
  ])("comment.create rejects %s and inserts nothing", ([, content]) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const id = createId();

      const result = yield* createReply(id, content);

      expect(result).toStrictEqual(unsupported("content"));
      expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "comment.edit rejects an unknown node and leaves the reply unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reply = yield* seedReply;

        const result = yield* runMutator(commentClientMutators.edit, {
          args: { id: reply.id, content: UNKNOWN_NODE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: reply.id },
        });

        expect(result).toStrictEqual(unsupported("content"));
        expect(stored.content).toEqual(validParagraphContent);
        expect(stored.editedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each<readonly [string, JSONContent]>([
    ["an unknown node", UNKNOWN_NODE],
    ["a poll", documentNode([pollNode()])],
  ])("message.create rejects %s and stores nothing", ([, content]) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const id = createId();

      const result = yield* sendMessage(id, content);

      expect(result).toStrictEqual(unsupported("content"));
      expect(yield* db.memberChatMessage.findUnique({ where: { id } })).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "message.edit rejects an unknown node and leaves the message unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        expect(yield* sendMessage(id, validParagraphContent)).toStrictEqual(
          Exit.succeed(undefined),
        );

        const result = yield* runMutator(messageClientMutators.edit, {
          args: { id, content: UNKNOWN_NODE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } });

        expect(result).toStrictEqual(unsupported("content"));
        expect(stored.content).toEqual(validParagraphContent);
        expect(stored.editedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "saves posts and replies with tables, quotes and polls, and messages with mentions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const replyId = createId();
        const messageId = createId();
        const mention = createContentWithPersonMention(FABIA_MEMBER_ID);

        expect(yield* createPost({ id: postId, content: richDocument() })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* createReply(replyId, richDocument())).toStrictEqual(Exit.succeed(undefined));
        expect(yield* sendMessage(messageId, mention)).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: replyId },
        });
        const message = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: messageId },
        });

        expect(post.content).toMatchObject({ content: [{}, TABLE, QUOTE, { type: "poll" }] });
        expect(reply.content).toMatchObject({ content: [{}, TABLE, QUOTE, { type: "poll" }] });
        expect(message.content).toEqual(mention);
        expect(yield* db.poll.count({ where: { postId } })).toBe(1);
        expect(yield* db.poll.count({ where: { commentId: replyId } })).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
