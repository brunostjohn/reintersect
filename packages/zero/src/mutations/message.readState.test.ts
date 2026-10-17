import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect, Equal, Exit, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { messageClientMutators } from "#mutations/index";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaCtx = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const inboundFromFabia = {
  fromMemberId_toMemberId: { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
};

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const conversationCtid = Effect.fn("test.conversationCtid")(function* (id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "MemberChatConversation" WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const sendMessage = (ctx: typeof brunoCtx, toMemberId: string) => {
  const id = createId();

  return runMutator(messageClientMutators.create, {
    args: {
      id,
      content: validParagraphContent,
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx,
  }).pipe(Effect.as(id));
};

interface CreateMemberOptions {
  deactivated: boolean;
  organizationId: string;
}

const createMember = Effect.fn(function* ({ deactivated, organizationId }: CreateMemberOptions) {
  const db = yield* PrismaService;
  const userId = createId();

  yield* db.user.create({
    data: {
      id: userId,
      name: "Test Partner",
      email: `${userId}@test.com`,
      emailVerified: true,
      firstName: "Test",
      lastName: "Partner",
    },
  });

  const member = yield* db.member.create({
    data: { id: createId(), userId, organizationId, role: "member", deactivated },
  });
  yield* db.actor.create({ data: { id: member.id, kind: "member", memberId: member.id } });

  return member.id;
});

describe("[zero.client] message.markUnread", () => {
  it.effect(
    "creates the inbound conversation row when none exists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = createId();

        yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId },
          ctx: brunoCtx,
        });

        const conversation = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        expect(conversation.id).toBe(conversationId);
        expect(conversation.markedUnreadAt).not.toBeNull();
        expect(conversation).toMatchObject({ unreadCount: 0, messageCount: 0, eventCount: 0 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps an existing row without touching its counters",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* sendMessage(fabiaCtx, BRUNO_MEMBER_ID);

        const before = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        });

        const after = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        expect(before.markedUnreadAt).toBeNull();
        expect(after.id).toBe(before.id);
        expect(after.markedUnreadAt).not.toBeNull();
        expect(after).toMatchObject({ unreadCount: 1, messageCount: 1, eventCount: 1 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "is cleared by readMessages together with the unread pointer",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage(fabiaCtx, BRUNO_MEMBER_ID);

        yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        });
        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        const conversation = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        expect(conversation.markedUnreadAt).toBeNull();
        expect(conversation.unreadCount).toBe(0);
        expect(conversation.lastReadMessageId).toBe(messageId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "is cleared by readMessages when only outbound messages exist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* sendMessage(brunoCtx, FABIA_MEMBER_ID);
        yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        });

        const marked = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        const conversation = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        expect(marked.markedUnreadAt).not.toBeNull();
        expect(conversation.markedUnreadAt).toBeNull();
        expect(conversation.lastReadMessageId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to mark a member's own notes unread",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: BRUNO_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "You cannot change read state or notifications for your own notes",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses deactivated and foreign-workspace partners",
    Effect.fn(
      function* () {
        const deactivatedId = yield* createMember({
          deactivated: true,
          organizationId: REINTERSECT_ORG_ID,
        });
        const foreignId = yield* createMember({
          deactivated: false,
          organizationId: SANDBOX_ORG_ID,
        });

        const deactivated = yield* runMutator(messageClientMutators.markUnread, {
          args: { fromMemberId: deactivatedId, conversationId: createId() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const foreign = yield* runMutator(messageClientMutators.mute, {
          args: { fromMemberId: foreignId, conversationId: createId() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(deactivated).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(foreign).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.mute and message.unmute", () => {
  it.effect(
    "mutes idempotently on an upserted row and unmutes without inserting",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(messageClientMutators.unmute, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        const afterNoopUnmute = yield* db.memberChatConversation.findUnique({
          where: inboundFromFabia,
        });

        const conversationId = createId();
        yield* runMutator(messageClientMutators.mute, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId },
          ctx: brunoCtx,
        });
        yield* runMutator(messageClientMutators.mute, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        });

        const muted = yield* db.memberChatConversation.findMany({
          where: { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
        });

        yield* runMutator(messageClientMutators.unmute, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        const unmuted = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });

        expect(afterNoopUnmute).toBeNull();
        expect(muted).toHaveLength(1);
        expect(muted[0]?.id).toBe(conversationId);
        expect(muted[0]?.notificationsMutedAt).not.toBeNull();
        expect(unmuted.notificationsMutedAt).toBeNull();
        expect(unmuted.markedUnreadAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to mute a member's own notes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageClientMutators.mute, {
          args: { fromMemberId: BRUNO_MEMBER_ID, conversationId: createId() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "You cannot change read state or notifications for your own notes",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.mute with a duration", () => {
  const findInbound = Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberChatConversation.findUniqueOrThrow({ where: inboundFromFabia });
  });

  it.effect(
    "mutes for the circle presets, keeps no end for indefinite or a bare mute, and unmute clears both",
    Effect.fn(
      function* () {
        yield* Effect.forEach(
          [
            { preset: "one_hour" as const, duration: Duration.hours(1) },
            { preset: "eight_hours" as const, duration: Duration.hours(8) },
            { preset: "one_day" as const, duration: Duration.days(1) },
            { preset: "one_week" as const, duration: Duration.days(7) },
            { preset: "indefinite" as const, duration: null },
            { preset: undefined, duration: null },
          ],
          Effect.fn(function* ({ preset, duration }) {
            yield* runMutator(messageClientMutators.mute, {
              args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId(), preset },
              ctx: brunoCtx,
            });

            const conversation = yield* findInbound;
            const mutedAt = conversation.notificationsMutedAt?.getTime() ?? null;
            const expectedUntil =
              duration === null || mutedAt === null
                ? null
                : new Date(mutedAt + Duration.toMillis(duration));

            expect(mutedAt).not.toBeNull();
            expect(conversation.notificationsMutedUntil).toEqual(expectedUntil);
          }),
          { discard: true },
        );

        yield* runMutator(messageClientMutators.mute, {
          args: { fromMemberId: FABIA_MEMBER_ID, conversationId: createId(), preset: "one_day" },
          ctx: brunoCtx,
        });
        yield* runMutator(messageClientMutators.unmute, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        const unmuted = yield* findInbound;

        expect(unmuted.notificationsMutedAt).toBeNull();
        expect(unmuted.notificationsMutedUntil).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "mutes until a typed time inside 30 days and refuses one in the past or past 30 days",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const rejected = Exit.fail(
          new InvalidArgumentException({
            message: "A timed mute needs a time in the next 30 days",
            argumentName: "until",
          }),
        );
        const typed = Date.now() + Duration.toMillis(Duration.days(3));

        const refused = yield* Effect.forEach(
          [Date.now() - 60_000, Date.now() + Duration.toMillis(Duration.days(31))],
          (until) =>
            runMutator(messageClientMutators.mute, {
              args: {
                fromMemberId: FABIA_MEMBER_ID,
                conversationId: createId(),
                preset: "custom",
                until,
              },
              ctx: brunoCtx,
            }).pipe(Effect.exit),
        );

        expect(refused.every((exit) => Equal.equals(exit, rejected))).toBe(true);
        expect(yield* db.memberChatConversation.findUnique({ where: inboundFromFabia })).toBeNull();

        yield* runMutator(messageClientMutators.mute, {
          args: {
            fromMemberId: FABIA_MEMBER_ID,
            conversationId: createId(),
            preset: "custom",
            until: typed,
          },
          ctx: brunoCtx,
        });

        const conversation = yield* findInbound;

        expect(conversation.notificationsMutedAt).not.toBeNull();
        expect(conversation.notificationsMutedUntil).toEqual(new Date(typed));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.readMessages", () => {
  it.effect(
    "writes nothing when the conversation is already read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage(fabiaCtx, BRUNO_MEMBER_ID);
        const read = { args: { fromMemberId: FABIA_MEMBER_ID }, ctx: brunoCtx };

        yield* runMutator(messageClientMutators.readMessages, read);

        const conversation = yield* db.memberChatConversation.findUniqueOrThrow({
          where: inboundFromFabia,
        });
        const before = yield* conversationCtid(conversation.id);

        yield* runMutator(messageClientMutators.readMessages, read);

        expect(conversation).toMatchObject({
          unreadCount: 0,
          markedUnreadAt: null,
          lastReadMessageId: messageId,
        });
        expect(yield* conversationCtid(conversation.id)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
