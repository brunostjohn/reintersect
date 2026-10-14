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
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { type DmCallPhase, insertDmCallMessage } from "#mutations/message.call";
import { sortedCallPair } from "#queries/calls";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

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

const record = (callId: string, phase: DmCallPhase, toMemberId = FABIA_MEMBER_ID) =>
  runMutator(insertDmCallMessage, {
    args: {
      id: createId(),
      callId,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId,
      phase,
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx,
  });

const callRows = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.findMany({
      where: { callId },
      orderBy: { createdAt: "asc" },
      select: { kind: true, systemData: true, fromMemberId: true, toMemberId: true },
    }),
  );

const conversation = (fromMemberId: string, toMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatConversation.findUniqueOrThrow({
      where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
      select: { unreadCount: true, messageCount: true, eventCount: true },
    }),
  );

describe("[zero.system] insertDmCallMessage", () => {
  it.effect(
    "writes one call row per call, counted as a message on both sides without unread",
    Effect.fn(
      function* () {
        const callId = yield* seedCall;

        yield* record(callId, "started");
        yield* record(callId, "started");

        expect(yield* callRows(callId)).toEqual([
          {
            kind: "call",
            systemData: { type: "call", phase: "started" },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(yield* conversation(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toEqual({
          unreadCount: 0,
          messageCount: 1,
          eventCount: 1,
        });
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toEqual({
          unreadCount: 0,
          messageCount: 1,
          eventCount: 1,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns the row into a missed call once and leaves it unread for the callee",
    Effect.fn(
      function* () {
        const callId = yield* seedCall;

        yield* record(callId, "started");
        yield* record(callId, "missed");
        yield* record(callId, "missed");
        yield* record(callId, "ended");

        expect(yield* callRows(callId)).toMatchObject([
          { systemData: { type: "call", phase: "missed" } },
        ]);
        expect(yield* conversation(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toEqual({
          unreadCount: 1,
          messageCount: 1,
          eventCount: 1,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ends a started call in place and posts the recap as its own row",
    Effect.fn(
      function* () {
        const callId = yield* seedCall;

        yield* record(callId, "started");
        yield* record(callId, "ended");
        yield* record(callId, "recap");
        yield* record(callId, "recap");

        expect(yield* callRows(callId)).toMatchObject([
          { systemData: { type: "call", phase: "ended" } },
          { systemData: { type: "call", phase: "recap" } },
        ]);
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toMatchObject({
          unreadCount: 0,
          messageCount: 2,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a call that isn't between the two people",
    Effect.fn(
      function* () {
        const callId = yield* seedCall;

        expect(yield* record(callId, "started", AUSTIN_MEMBER_ID).pipe(Effect.exit)).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That call isn't between these people" })),
        );
        expect(yield* callRows(callId)).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
