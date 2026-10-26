import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  type ActivityReasonEntry,
  activitySubjectKey,
  legacyOpenRequest,
} from "@reintersect/effect/schema";
import { Array, Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { callDmClientMutators } from "#mutations/calls.dm";
import { callDmScheduleClientMutators } from "#mutations/calls.dmSchedule";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const startArgs = (callId: string, partnerMemberId: string) => ({
  callId,
  partnerMemberId,
  callerParticipantId: createId(),
  partnerParticipantId: createId(),
  messageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
});

const startDmCall = (callId: string) =>
  runTransaction(
    callDmClientMutators.startDm.effect({
      args: startArgs(callId, FABIA_MEMBER_ID),
      ctx: brunoCtx,
    }),
  );

describe("[zero.client] calls.startDm", () => {
  it.effect(
    "stores the pair sorted, with no circle, both participants and the DM call row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        const result = yield* startDmCall(callId);

        const call = yield* db.call
          .findUnique({ where: { id: callId }, include: { participants: true } })
          .pipe(Effect.andThen(Option.fromNullable));
        const rows = yield* db.memberChatMessage.findMany({ where: { callId, kind: "call" } });

        expect(result).toStrictEqual({ callId, started: true });
        expect(call.teamId).toBeNull();
        expect(call.postId).toBeNull();
        expect([call.dmMemberAId, call.dmMemberBId]).toStrictEqual(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );
        expect(call.ringOutcome).toBeNull();
        expect(call.status).toBe("scheduled");
        expect(call.scheduledFor).toBeNull();
        expect(call.createdById).toBe(BRUNO_MEMBER_ID);
        expect(call.participants.map(({ memberId }) => memberId).sort()).toStrictEqual(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );
        expect(
          call.participants.find(({ memberId }) => memberId === FABIA_MEMBER_ID)?.invitedAt,
        ).not.toBeNull();
        expect(rows).toHaveLength(1);
        expect(rows[0]?.fromMemberId).toBe(BRUNO_MEMBER_ID);
        expect(rows[0]?.toMemberId).toBe(FABIA_MEMBER_ID);
        expect(rows[0]?.systemData).toStrictEqual({ type: "call", phase: "started" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns the pair's open call instead of starting a second one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const firstId = createId();

        yield* startDmCall(firstId);
        const second = yield* runTransaction(
          callDmClientMutators.startDm.effect({
            args: startArgs(createId(), BRUNO_MEMBER_ID),
            ctx: fabiaCtx,
          }),
        );

        const calls = yield* db.call.findMany({ where: { dmMemberAId: { not: null } } });

        expect(second).toStrictEqual({ callId: firstId, started: false });
        expect(calls.map(({ id }) => id)).toStrictEqual([firstId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a call to yourself",
    Effect.fn(
      function* () {
        const exit = yield* runMutator(callDmClientMutators.startDm, {
          args: startArgs(createId(), BRUNO_MEMBER_ID),
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(exit).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A call needs someone else on the other end",
              argumentName: "partnerMemberId",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a deactivated partner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        const exit = yield* startDmCall(createId()).pipe(Effect.exit);
        const calls = yield* db.call.count({ where: { dmMemberAId: { not: null } } });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(calls).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const seedDmRequests = Effect.fn("test.seedDmRequests")(function* (plannedCallId: string) {
  const db = yield* PrismaService;
  const subject = { kind: "dm" as const, id: FABIA_MEMBER_ID };
  const reasons: ReadonlyArray<ActivityReasonEntry> = [
    {
      reason: "callSoon",
      tier: "needsYou",
      actorId: FABIA_MEMBER_ID,
      at: 1000,
      sourceKey: `call:${plannedCallId}:reminder`,
      target: plannedCallId,
      verb: "join",
      request: { identity: `call:${plannedCallId}:join`, mode: "exact" },
    },
    {
      reason: "callMissed",
      tier: "needsYou",
      actorId: FABIA_MEMBER_ID,
      at: 2000,
      sourceKey: "call:missed-1:missed",
      target: "missed-1",
      verb: "callBack",
      request: { identity: "call:missed-1:callBack", mode: "conversational" },
    },
  ];

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
      subjectKind: "dm",
      subjectId: FABIA_MEMBER_ID,
      tier: "needsYou",
      reason: "callMissed",
      reasonAt: new Date(2000),
      reasons: [...reasons],
      lastEventAt: new Date(2000),
      unread: true,
      hasOpenRequest: true,
      openRequests: Array.map(reasons, (entry) => ({
        ...legacyOpenRequest(subject, entry),
        identity: entry.request?.identity ?? "",
        mode: entry.request?.mode ?? "exact",
      })),
    },
  });
});

describe("[zero.client] calls.startDm Activity", () => {
  it.effect(
    "settles the pair's missed-call request and keeps a planned call's Join",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedDmRequests("planned-1");
        yield* startDmCall(createId());

        const item = yield* db.activityItem.findUniqueOrThrow({
          where: {
            memberId_subjectKey: {
              memberId: BRUNO_MEMBER_ID,
              subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
            },
          },
        });
        const records = yield* db.activityRequestRecord.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
          select: { requestIdentity: true, kind: true },
        });

        expect(item.openRequests).toMatchObject([{ identity: "call:planned-1:join" }]);
        expect(records).toEqual([{ requestIdentity: "call:missed-1:callBack", kind: "settled" }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] calls.declineDm", () => {
  it.effect(
    "lets the callee decline once and leaves the caller unable to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        yield* startDmCall(callId);

        const fromCaller = yield* runMutator(callDmClientMutators.declineDm, {
          args: { callId },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const first = yield* runTransaction(
          callDmClientMutators.declineDm.effect({ args: { callId }, ctx: fabiaCtx }),
        );
        const again = yield* runTransaction(
          callDmClientMutators.declineDm.effect({ args: { callId }, ctx: fabiaCtx }),
        );

        const call = yield* db.call
          .findUnique({ where: { id: callId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(Exit.isFailure(fromCaller)).toBe(true);
        expect(first).toStrictEqual({ declined: true });
        expect(again).toStrictEqual({ declined: false });
        expect(call.ringOutcome).toBe("declined");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides the call from someone outside the pair",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* startDmCall(callId);

        const exit = yield* runMutator(callDmClientMutators.declineDm, {
          args: { callId },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const DAY_MS = 86_400_000;

const scheduleArgs = (callId: string, partnerMemberId: string, scheduledFor: number) => ({
  ...startArgs(callId, partnerMemberId),
  scheduledFor,
  durationMinutes: 30,
  timeZone: "Europe/Dublin",
});

const scheduleDmCall = (callId: string, scheduledFor: number) =>
  runTransaction(
    callDmScheduleClientMutators.scheduleDm.effect({
      args: scheduleArgs(callId, FABIA_MEMBER_ID, scheduledFor),
      ctx: brunoCtx,
    }),
  );

describe("[zero.client] calls.scheduleDm", () => {
  it.effect(
    "plans the pair's call with a placeholder share token and one card",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const scheduledFor = Date.now() + DAY_MS;

        yield* runMutator(callDmScheduleClientMutators.scheduleDm, {
          args: scheduleArgs(callId, FABIA_MEMBER_ID, scheduledFor),
          ctx: brunoCtx,
        });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const cards = yield* db.memberChatMessage.findMany({
          where: { callId },
          select: { kind: true, systemData: true, fromMemberId: true, toMemberId: true },
        });

        expect(call).toMatchObject({
          status: "scheduled",
          scheduledFor: new Date(scheduledFor),
          durationMinutes: 30,
          createdById: BRUNO_MEMBER_ID,
          shareToken: callId,
          ringOutcome: null,
        });
        expect(cards).toStrictEqual([
          {
            kind: "call",
            systemData: { type: "call", phase: "scheduled" },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a call to yourself and a start time that has passed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const toSelf = yield* runMutator(callDmScheduleClientMutators.scheduleDm, {
          args: scheduleArgs(createId(), BRUNO_MEMBER_ID, Date.now() + DAY_MS),
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const past = yield* scheduleDmCall(createId(), Date.now() - DAY_MS).pipe(Effect.exit);

        expect(toSelf).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A call needs someone else on the other end",
              argumentName: "partnerMemberId",
            }),
          ),
        );
        expect(past).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A scheduled call must start in the future",
              argumentName: "scheduledFor",
            }),
          ),
        );
        expect(yield* db.call.count({ where: { dmMemberAId: { not: null } } })).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "treats a replay of the same call as done",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const scheduledFor = Date.now() + DAY_MS;

        const first = yield* scheduleDmCall(callId, scheduledFor);
        const again = yield* scheduleDmCall(callId, scheduledFor);

        expect(first).toStrictEqual({ created: true });
        expect(again).toStrictEqual({ created: false });
        expect(yield* db.memberChatMessage.count({ where: { callId } })).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("Call_scope_check", () => {
  it.effect(
    "rejects a call with both a circle and a pair, and an unsorted pair",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const base = (id: string) => ({
          id,
          organizationId: REINTERSECT_ORG_ID,
          createdById: BRUNO_MEMBER_ID,
          shareToken: id,
          roomName: `call_${id}`,
        });
        const [low, high] = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort();
        const bothId = createId();
        const unsortedId = createId();

        const both = yield* db.call
          .create({
            data: {
              ...base(bothId),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              dmMemberAId: low,
              dmMemberBId: high,
            },
          })
          .pipe(Effect.exit);
        const unsorted = yield* db.call
          .create({ data: { ...base(unsortedId), dmMemberAId: high, dmMemberBId: low } })
          .pipe(Effect.exit);
        const neither = yield* db.call.create({ data: base(createId()) }).pipe(Effect.exit);

        expect(Exit.isFailure(both)).toBe(true);
        expect(Exit.isFailure(unsorted)).toBe(true);
        expect(Exit.isFailure(neither)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
