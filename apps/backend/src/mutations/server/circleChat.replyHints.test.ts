import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { vi } from "vitest";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const send = Effect.fn("test.sendChatMessage")(function* (text: string) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const move = (messageId: string, toPostId: string | null) =>
  runMutator(circleChatServerMutators.moveMessages, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [messageId],
      toPostId,
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

const seedHint = Effect.fn("test.seedHint")(function* (replyId: string) {
  const db = yield* PrismaService;

  yield* db.postReplyHint.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: null,
      replyId,
      status: "answered",
      answer: "Four hours.",
      citations: [],
      promptVersion: "test",
      modelId: "test",
    },
  });
});

const hintOf = (replyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.postReplyHint.findMany({
      where: { replyId },
      select: { postId: true, status: true, answer: true },
    }),
  );

describe("[zero.server] circleChat quiet hints", () => {
  it.effect(
    "keeps a message's quiet hint through filing, moving and unfiling",
    Effect.fn(
      function* () {
        const messageId = yield* send("how long is the digest window now?");

        yield* seedHint(messageId);

        const first = yield* startConversation(messageId);

        expect(yield* hintOf(messageId)).toEqual([
          { postId: first, status: "answered", answer: "Four hours." },
        ]);

        const second = yield* startConversation(yield* send("Shipping the digest change"));

        yield* move(messageId, second);

        expect(yield* hintOf(messageId)).toEqual([
          { postId: second, status: "answered", answer: "Four hours." },
        ]);

        yield* move(messageId, null);

        expect(yield* hintOf(messageId)).toEqual([
          { postId: null, status: "answered", answer: "Four hours." },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
