import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "#__test__/index";
import { circleChatClientMutators, postClientMutators } from "#mutations/index";

const STARTED_AT = Date.UTC(2026, 9, 9, 9, 0);

const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt: STARTED_AT,
      eventId: createUlid(STARTED_AT),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface SendFiledOptions {
  readonly postId: string;
  readonly ctx: typeof BRUNO_CTX;
  readonly minute: number;
}

const sendFiled = Effect.fn("test.sendFiled")(function* ({
  postId,
  ctx,
  minute,
}: SendFiledOptions) {
  const id = createId();
  const createdAt = STARTED_AT + minute * 60_000;

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: createId(),
    },
    ctx,
  });

  return { id, createdAt };
});

const move = (messageId: string, toPostId: string) =>
  runMutator(circleChatClientMutators.moveMessages, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [messageId],
      toPostId,
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

const member = Effect.fn("test.member")(function* (postId: string, memberId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationMember.findUnique({
    where: { postId_memberId: { postId, memberId } },
  });
});

const lastMessageAt = Effect.fn("test.lastMessageAt")(function* (postId: string) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

  return card.lastMessageAt.getTime();
});

describe("[zero.client] circleChat source recount", () => {
  it.effect(
    "drops a misfiled author from the source and moves its last message time back",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const kept = yield* sendFiled({ postId: source, ctx: BRUNO_CTX, minute: 1 });
        const misfiled = yield* sendFiled({ postId: source, ctx: FABIA_CTX, minute: 2 });

        expect(yield* lastMessageAt(source)).toBe(misfiled.createdAt);

        yield* move(misfiled.id, target);

        expect(yield* member(source, FABIA_MEMBER_ID)).toBeNull();
        expect(yield* member(source, BRUNO_MEMBER_ID)).toMatchObject({
          participant: true,
          messageCount: 2,
        });
        expect(yield* lastMessageAt(source)).toBe(kept.createdAt);
        expect(yield* member(target, FABIA_MEMBER_ID)).toMatchObject({
          participant: true,
          messageCount: 1,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a waited-on author as a member but no longer a participant",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const misfiled = yield* sendFiled({ postId: source, ctx: FABIA_CTX, minute: 1 });

        yield* db.conversationMember.update({
          where: { postId_memberId: { postId: source, memberId: FABIA_MEMBER_ID } },
          data: { waitingOn: true, waitingSince: new Date(STARTED_AT) },
        });
        yield* move(misfiled.id, target);

        expect(yield* member(source, FABIA_MEMBER_ID)).toMatchObject({
          participant: false,
          waitingOn: true,
          messageCount: 0,
          lastMessageAt: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "counts a message moved away and back exactly once",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const message = yield* sendFiled({ postId: source, ctx: FABIA_CTX, minute: 1 });

        yield* move(message.id, target);
        yield* move(message.id, source);

        expect(yield* member(source, FABIA_MEMBER_ID)).toMatchObject({
          participant: true,
          messageCount: 1,
          lastMessageAt: new Date(message.createdAt),
        });
        expect(yield* member(target, FABIA_MEMBER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
