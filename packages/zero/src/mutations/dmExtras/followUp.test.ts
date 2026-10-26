import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { type ActivityReasonEntry, activitySubjectKey } from "@reintersect/effect/schema";
import { Duration, Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  migratedActivityFields,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { type FollowUpKind, followUpClientMutators } from "#mutations/index";

const AT = Date.UTC(2026, 9, 11, 9);

const DAY = Duration.toMillis(Duration.days(1));

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

interface SeedDmOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

const seedDm = Effect.fn("test.seedDm")(function* ({ fromMemberId, toMemberId }: SeedDmOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId,
      toMemberId,
      content: text("Can you send the deck?"),
      createdAt: new Date(AT - DAY),
    },
  });

  return message.id;
});

interface SetOptions {
  readonly messageId: string;
  readonly kind: FollowUpKind;
  readonly dueAt: number;
  readonly setAt?: number;
}

const setFollowUp = ({ messageId, kind, dueAt, setAt = AT }: SetOptions) =>
  runMutator(followUpClientMutators.set, {
    args: { messageKind: "dm", messageId, kind, dueAt, setAt },
    ctx: BRUNO_CTX,
  });

const brunoFollowUpId = (messageId: string) => `fu_${BRUNO_MEMBER_ID}_${messageId}`;

const findFollowUp = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.followUp.findUnique({ where: { id } }));

const NEXT_YEAR_ONLY = Exit.fail(
  new InvalidArgumentException({
    message: "A follow-up needs a time in the next year",
    argumentName: "dueAt",
  }),
);

describe("[zero.client] followUp.set", () => {
  it.effect(
    "waits for a reply to a DM you sent",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });

        yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY });

        const followUp = yield* findFollowUp(brunoFollowUpId(messageId));

        expect(followUp).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dmMessageId: messageId,
          chatMessageId: null,
          partnerMemberId: FABIA_MEMBER_ID,
          teamId: null,
          status: "pending",
          firedAt: null,
          closedAt: null,
        });
        expect(followUp?.dueAt.getTime()).toBe(AT + DAY);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to wait for a reply to a message you received",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
        });

        const result = yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "You can only wait for a reply to a message you sent",
            }),
          ),
        );
        expect(yield* findFollowUp(brunoFollowUpId(messageId))).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reminds you about a message you received",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
        });

        yield* setFollowUp({ messageId, kind: "remindMe", dueAt: AT + DAY });

        expect(yield* findFollowUp(brunoFollowUpId(messageId))).toMatchObject({
          kind: "remindMe",
          dmMessageId: messageId,
          partnerMemberId: FABIA_MEMBER_ID,
          status: "pending",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a time in the past or more than a year out",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });

        const past = yield* setFollowUp({ messageId, kind: "remindMe", dueAt: AT - 1 }).pipe(
          Effect.exit,
        );
        const tooFar = yield* setFollowUp({
          messageId,
          kind: "remindMe",
          dueAt: AT + 366 * DAY,
        }).pipe(Effect.exit);

        expect(past).toStrictEqual(NEXT_YEAR_ONLY);
        expect(tooFar).toStrictEqual(NEXT_YEAR_ONLY);
        expect(yield* findFollowUp(brunoFollowUpId(messageId))).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "takes a typed time right up to the end of the year window, and refuses the moment it was set",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
        });

        const atSetTime = yield* runMutator(followUpClientMutators.set, {
          args: {
            messageKind: "dm",
            messageId,
            kind: "remindMe",
            dueAt: AT,
            setAt: AT,
            source: "typed",
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(atSetTime).toStrictEqual(NEXT_YEAR_ONLY);

        yield* runMutator(followUpClientMutators.set, {
          args: {
            messageKind: "dm",
            messageId,
            kind: "remindMe",
            dueAt: AT + 365 * DAY,
            setAt: AT,
            source: "typed",
          },
          ctx: BRUNO_CTX,
        });

        expect((yield* findFollowUp(brunoFollowUpId(messageId)))?.dueAt.getTime()).toBe(
          AT + 365 * DAY,
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a DM between two other people",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: AUSTIN_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* setFollowUp({ messageId, kind: "remindMe", dueAt: AT + DAY }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findFollowUp(brunoFollowUpId(messageId))).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one follow-up per message and makes it pending again on a second set",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const id = brunoFollowUpId(messageId);

        yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY });
        yield* db.followUp.update({
          where: { id },
          data: { status: "fired", firedAt: new Date(AT + DAY) },
        });
        yield* setFollowUp({
          messageId,
          kind: "noReplyBy",
          dueAt: AT + 3 * DAY,
          setAt: AT + 2 * DAY,
        });

        const rows = yield* db.followUp.findMany({ where: { dmMessageId: messageId } });

        expect(rows).toHaveLength(1);
        expect(rows).toMatchObject([{ id, status: "pending", firedAt: null }]);
        expect(rows.map(({ dueAt, createdAt }) => [dueAt.getTime(), createdAt.getTime()])).toEqual([
          [AT + 3 * DAY, AT],
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] followUp.cancel", () => {
  it.effect(
    "cancels a pending follow-up once",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const id = brunoFollowUpId(messageId);
        const cancel = () =>
          runTransaction(followUpClientMutators.cancel.effect({ args: { id }, ctx: BRUNO_CTX }));

        yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY });

        expect(yield* cancel()).toStrictEqual({ changed: true });

        const followUp = yield* findFollowUp(id);

        expect(followUp?.status).toBe("cancelled");
        expect(followUp?.closedAt).toBeInstanceOf(Date);
        expect(yield* cancel()).toStrictEqual({ changed: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "settles the follow-up activity when cancelling one that already fired",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const id = brunoFollowUpId(messageId);
        const entry: ActivityReasonEntry = {
          reason: "followUp",
          tier: "needsYou",
          actorId: null,
          at: AT + DAY,
          sourceKey: `follow-up:${id}`,
          target: null,
          verb: "nudge",
        };

        yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY });
        yield* db.followUp.update({
          where: { id },
          data: { status: "fired", firedAt: new Date(AT + DAY) },
        });

        const item = yield* db.activityItem.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
            subjectKind: "dm",
            subjectId: FABIA_MEMBER_ID,
            tier: "needsYou",
            reason: "followUp",
            reasonAt: new Date(AT + DAY),
            reasons: [entry],
            sourceKeys: [entry.sourceKey],
            primaryVerb: "nudge",
            lastEventAt: new Date(AT + DAY),
            ...migratedActivityFields({
              subject: { kind: "dm", id: FABIA_MEMBER_ID },
              reasons: [entry],
            }),
          },
        });

        yield* runMutator(followUpClientMutators.cancel, { args: { id }, ctx: BRUNO_CTX });

        expect((yield* findFollowUp(id))?.status).toBe("cancelled");
        expect(yield* db.activityItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({
          state: "seen",
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to cancel someone else's follow-up",
    Effect.fn(
      function* () {
        const messageId = yield* seedDm({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        });
        const id = brunoFollowUpId(messageId);

        yield* setFollowUp({ messageId, kind: "noReplyBy", dueAt: AT + DAY });

        const result = yield* runMutator(followUpClientMutators.cancel, {
          args: { id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* findFollowUp(id))?.status).toBe("pending");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
