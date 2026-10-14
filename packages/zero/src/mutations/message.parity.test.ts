import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { messageClientMutators } from "#mutations/index";
import { sortedCallPair } from "#queries/calls";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

const mentioning = (id: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "mention", attrs: { id, itemType: "person", text: "Austin" } }],
    },
  ],
});

const downgraded = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "@Austin" }] }],
};

interface SendOptions {
  readonly id: string;
  readonly toMemberId: string;
  readonly content: object;
  readonly replyTo?: string;
}

const send = ({ id, toMemberId, content, replyTo }: SendOptions) =>
  runMutator(messageClientMutators.create, {
    args: {
      id,
      content,
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
      ...(replyTo === undefined ? {} : { replyToMessageId: replyTo }),
    },
    ctx,
  });

const findMessage = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberChatMessage.findUniqueOrThrow({ where: { id } }));

const seedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { dmMemberAId, dmMemberBId } = sortedCallPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
  const call = yield* db.call.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdById: BRUNO_MEMBER_ID,
      shareToken: createId(),
      roomName: createId(),
      dmMemberAId,
      dmMemberBId,
    },
  });

  return call.id;
});

describe("[zero.client] message inline replies", () => {
  it.effect(
    "stores a reply to a message in the same pair as a plain message",
    Effect.fn(
      function* () {
        const targetId = createId();
        const replyId = createId();

        yield* send({ id: targetId, toMemberId: FABIA_MEMBER_ID, content: text("Lunch?") });
        yield* send({
          id: replyId,
          toMemberId: FABIA_MEMBER_ID,
          content: text("Or coffee"),
          replyTo: targetId,
        });

        expect(yield* findMessage(replyId)).toMatchObject({
          kind: "message",
          replyToMessageId: targetId,
          callId: null,
          systemData: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a reply to a message from another pair",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const elsewhere = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: AUSTIN_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: text("Not yours"),
          },
        });
        const replyId = createId();

        const result = yield* send({
          id: replyId,
          toMemberId: FABIA_MEMBER_ID,
          content: text("Peeking"),
          replyTo: elsewhere.id,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.memberChatMessage.findUnique({ where: { id: replyId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the reply when its target is deleted, pointing nowhere",
    Effect.fn(
      function* () {
        const targetId = createId();
        const replyId = createId();

        yield* send({ id: targetId, toMemberId: FABIA_MEMBER_ID, content: text("Typo") });
        yield* send({
          id: replyId,
          toMemberId: FABIA_MEMBER_ID,
          content: text("Ignore that"),
          replyTo: targetId,
        });
        yield* runMutator(messageClientMutators.delete, { args: { id: targetId }, ctx });

        expect(yield* findMessage(replyId)).toMatchObject({ replyToMessageId: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message mention scope", () => {
  it.effect(
    "turns a mention of someone outside the pair into text on send",
    Effect.fn(
      function* () {
        const id = createId();

        yield* send({ id, toMemberId: FABIA_MEMBER_ID, content: mentioning(AUSTIN_MEMBER_ID) });

        expect((yield* findMessage(id)).content).toEqual(downgraded);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a mention of the partner on send",
    Effect.fn(
      function* () {
        const id = createId();

        yield* send({ id, toMemberId: FABIA_MEMBER_ID, content: mentioning(FABIA_MEMBER_ID) });

        expect((yield* findMessage(id)).content).toEqual(mentioning(FABIA_MEMBER_ID));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns a mention of someone outside the pair into text on edit",
    Effect.fn(
      function* () {
        const id = createId();

        yield* send({ id, toMemberId: FABIA_MEMBER_ID, content: text("Draft") });
        yield* runMutator(messageClientMutators.edit, {
          args: { id, content: mentioning(AUSTIN_MEMBER_ID) },
          ctx,
        });

        expect((yield* findMessage(id)).content).toEqual(downgraded);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message call and agent rows", () => {
  it.effect(
    "refuses to edit or delete a call row, even for its sender",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = yield* seedCall;
        const row = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            kind: "call",
            callId,
            systemData: { type: "call", phase: "started" },
            content: { type: "doc", content: [] },
          },
        });
        const refused = new NotAllowedException({
          message: "Call and system rows can't be changed",
        });

        expect(
          yield* runMutator(messageClientMutators.edit, {
            args: { id: row.id, content: text("Rewritten") },
            ctx,
          }).pipe(Effect.exit),
        ).toStrictEqual(Exit.fail(refused));
        expect(
          yield* runMutator(messageClientMutators.delete, { args: { id: row.id }, ctx }).pipe(
            Effect.exit,
          ),
        ).toStrictEqual(Exit.fail(refused));
        expect(yield* findMessage(row.id)).toMatchObject({ kind: "call" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to edit or delete an agent row, even for the member it was written for",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const row = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            kind: "agent",
            systemData: { type: "agent", turnId: "turn-1" },
            content: text("Here is the plan"),
          },
        });
        const refused = new NotAllowedException({
          message: "Call and system rows can't be changed",
        });

        expect(
          yield* runMutator(messageClientMutators.edit, {
            args: { id: row.id, content: text("Rewritten") },
            ctx,
          }).pipe(Effect.exit),
        ).toStrictEqual(Exit.fail(refused));
        expect(
          yield* runMutator(messageClientMutators.delete, { args: { id: row.id }, ctx }).pipe(
            Effect.exit,
          ),
        ).toStrictEqual(Exit.fail(refused));
        expect(yield* findMessage(row.id)).toMatchObject({
          kind: "agent",
          content: text("Here is the plan"),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
