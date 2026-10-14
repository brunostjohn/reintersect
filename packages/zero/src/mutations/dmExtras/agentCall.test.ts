import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  runZQL,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { CallNotScheduledError, callClientMutators } from "#mutations/calls";
import { callDmClientMutators } from "#mutations/calls.dm";
import { type ScheduleDmCallArgsSchema, scheduleDmCall } from "#mutations/index";
import { insertDmCallMessage } from "#mutations/message.call";
import { callQueries } from "#queries/calls";

type CallArgs = typeof ScheduleDmCallArgsSchema.Type;

const DAY_MS = 86_400_000;

const TEST_TIMEOUT = { timeout: 30_000 };

const tomorrow = () => Date.now() + DAY_MS;

const callArgs = (overrides: Partial<CallArgs> = {}): CallArgs => ({
  callId: createId(),
  partnerMemberId: FABIA_MEMBER_ID,
  callerParticipantId: createId(),
  partnerParticipantId: createId(),
  messageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  shareToken: createId(),
  scheduledFor: tomorrow(),
  durationMinutes: 30,
  timeZone: "Europe/Dublin",
  ...overrides,
});

const plan = (args: CallArgs) => runMutator(scheduleDmCall, { args, ctx: BRUNO_CTX });

const ring = (callId: string) =>
  runTransaction(
    callDmClientMutators.startDm.effect({
      args: {
        callId,
        partnerMemberId: FABIA_MEMBER_ID,
        callerParticipantId: createId(),
        partnerParticipantId: createId(),
        messageId: createId(),
        conversationId: createId(),
        reverseConversationId: createId(),
      },
      ctx: BRUNO_CTX,
    }),
  );

const cardRows = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.findMany({
      where: { callId },
      select: { kind: true, systemData: true, fromMemberId: true, toMemberId: true },
    }),
  );

const moveArgs = (callId: string, scheduledFor: number) => ({
  callId,
  eventId: createUlid(Date.now()),
  scheduledFor,
});

describe("[zero.system] scheduleDmCall", () => {
  it.effect(
    "plans a call between the two people with one card in their conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = callArgs({ title: "Launch check-in" });

        const first = yield* runTransaction(scheduleDmCall.effect({ args, ctx: BRUNO_CTX }));
        const again = yield* runTransaction(
          scheduleDmCall.effect({
            args: {
              ...args,
              messageId: createId(),
              callerParticipantId: createId(),
              partnerParticipantId: createId(),
            },
            ctx: BRUNO_CTX,
          }),
        );

        const call = yield* db.call.findUniqueOrThrow({
          where: { id: args.callId },
          include: { participants: { orderBy: { memberId: "asc" } } },
        });

        expect(first).toStrictEqual({ created: true });
        expect(again).toStrictEqual({ created: false });
        expect(call).toMatchObject({
          teamId: null,
          postId: null,
          createdById: BRUNO_MEMBER_ID,
          status: "scheduled",
          scheduledFor: new Date(args.scheduledFor),
          durationMinutes: 30,
          timeZone: "Europe/Dublin",
          title: "Launch check-in",
          shareToken: args.shareToken,
          ringOutcome: null,
          scheduleSequence: 0,
        });
        expect([call.dmMemberAId, call.dmMemberBId]).toStrictEqual(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );
        expect(
          call.participants.map(({ memberId, invitedAt }) => ({
            memberId,
            invited: invitedAt !== null,
          })),
        ).toStrictEqual(
          [
            { memberId: BRUNO_MEMBER_ID, invited: false },
            { memberId: FABIA_MEMBER_ID, invited: true },
          ].sort((left, right) => left.memberId.localeCompare(right.memberId)),
        );
        expect(yield* cardRows(args.callId)).toStrictEqual([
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
    TEST_TIMEOUT,
  );

  it.effect(
    "rings nobody, unlike a call started now",
    Effect.fn(
      function* () {
        const planned = callArgs();
        const ringingId = createId();

        yield* plan(planned);

        const beforeRing = yield* runZQL(callQueries.ringingForMe.fn({ args: {}, ctx: FABIA_CTX }));

        yield* ring(ringingId);

        const afterRing = yield* runZQL(callQueries.ringingForMe.fn({ args: {}, ctx: FABIA_CTX }));

        expect(beforeRing).toStrictEqual([]);
        expect(afterRing.map(({ id }) => id)).toStrictEqual([ringingId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "is not the conversation's open call until someone joins it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const planned = callArgs();
        const open = () =>
          runZQL(
            callQueries.dmOpen.fn({ args: { partnerMemberId: FABIA_MEMBER_ID }, ctx: BRUNO_CTX }),
          );

        yield* plan(planned);

        const whilePlanned = yield* open();

        yield* db.call.update({ where: { id: planned.callId }, data: { status: "live" } });

        const onceLive = yield* open();

        expect(whilePlanned).toBeUndefined();
        expect(onceLive?.id).toBe(planned.callId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves the Call button free until the planned time is near",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const planned = callArgs();
        const startedId = createId();

        yield* plan(planned);

        const whileFarOff = yield* ring(startedId);

        yield* db.call.update({ where: { id: startedId }, data: { status: "ended" } });
        yield* db.call.update({
          where: { id: planned.callId },
          data: { scheduledFor: new Date(60_000) },
        });

        const onceDue = yield* ring(createId());

        expect(whileFarOff).toStrictEqual({ callId: startedId, started: true });
        expect(onceDue).toStrictEqual({ callId: planned.callId, started: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a time that has passed, a call with oneself, and someone outside the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const past = callArgs({ scheduledFor: 0 });
        const alone = callArgs({ partnerMemberId: BRUNO_MEMBER_ID });
        const stranger = callArgs({ partnerMemberId: createId() });

        const exits = yield* Effect.forEach([past, alone, stranger], (args) =>
          plan(args).pipe(Effect.exit),
        );

        expect(exits.map(Exit.isFailure)).toStrictEqual([true, true, true]);
        expect(
          yield* db.call.count({
            where: { id: { in: [past.callId, alone.callId, stranger.callId] } },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "moves its card on to missed when the call is settled",
    Effect.fn(
      function* () {
        const args = callArgs();

        yield* plan(args);
        yield* runMutator(insertDmCallMessage, {
          args: {
            id: createId(),
            callId: args.callId,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            phase: "missed",
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* cardRows(args.callId)).toMatchObject([
          { kind: "call", systemData: { type: "call", phase: "missed" } },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );
});

describe("[zero.client] moving and cancelling a planned call between two people", () => {
  it.effect(
    "lets either person move it, and nobody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = callArgs();
        const byOrganiser = args.scheduledFor + DAY_MS;
        const byPartner = args.scheduledFor + 2 * DAY_MS;

        yield* plan(args);
        yield* runMutator(callClientMutators.reschedule, {
          args: { ...moveArgs(args.callId, byOrganiser), durationMinutes: 45 },
          ctx: BRUNO_CTX,
        });

        const afterOrganiser = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });

        yield* runMutator(callClientMutators.reschedule, {
          args: { ...moveArgs(args.callId, byPartner), timeZone: "America/New_York" },
          ctx: FABIA_CTX,
        });

        const afterPartner = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });
        const outsider = yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(args.callId, byPartner + DAY_MS),
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const missing = yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(createId(), byPartner + DAY_MS),
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const afterOutsider = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });

        expect(afterOrganiser).toMatchObject({
          scheduledFor: new Date(byOrganiser),
          durationMinutes: 45,
          timeZone: "Europe/Dublin",
          scheduleSequence: 1,
          status: "scheduled",
        });
        expect(afterPartner).toMatchObject({
          scheduledFor: new Date(byPartner),
          durationMinutes: 45,
          timeZone: "America/New_York",
          scheduleSequence: 2,
          status: "scheduled",
        });
        expect(Exit.isFailure(outsider)).toBe(true);
        expect(outsider).toStrictEqual(missing);
        expect(afterOutsider.scheduledFor).toStrictEqual(new Date(byPartner));
        expect(yield* db.teamMessageBoardPostEvent.count({ where: { callId: args.callId } })).toBe(
          0,
        );
        expect(yield* cardRows(args.callId)).toMatchObject([
          { systemData: { type: "call", phase: "scheduled" } },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "lets either person cancel it, and nobody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const byPartner = callArgs();
        const byOrganiser = callArgs();

        yield* plan(byPartner);
        yield* plan(byOrganiser);

        const outsider = yield* runMutator(callClientMutators.cancel, {
          args: { callId: byPartner.callId },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const missing = yield* runMutator(callClientMutators.cancel, {
          args: { callId: createId() },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const untouched = yield* db.call.findUniqueOrThrow({ where: { id: byPartner.callId } });

        yield* runMutator(callClientMutators.cancel, {
          args: { callId: byPartner.callId },
          ctx: FABIA_CTX,
        });
        yield* runMutator(callClientMutators.cancel, {
          args: { callId: byOrganiser.callId },
          ctx: BRUNO_CTX,
        });

        const again = yield* runMutator(callClientMutators.cancel, {
          args: { callId: byPartner.callId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const cancelled = yield* db.call.findMany({
          where: { id: { in: [byPartner.callId, byOrganiser.callId] } },
          select: { status: true },
        });

        expect(Exit.isFailure(outsider)).toBe(true);
        expect(outsider).toStrictEqual(missing);
        expect(untouched.status).toBe("scheduled");
        expect(cancelled).toStrictEqual([{ status: "cancelled" }, { status: "cancelled" }]);
        expect(again).toStrictEqual(
          Exit.fail(new CallNotScheduledError({ callId: byPartner.callId })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a ringing call alone: it is neither moved nor cancelled this way",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* ring(callId);

        const cancelled = yield* runMutator(callClientMutators.cancel, {
          args: { callId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const moved = yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(callId, tomorrow()),
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(cancelled).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
        expect(moved).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
        expect(call).toMatchObject({
          status: "scheduled",
          scheduledFor: null,
          scheduleSequence: 0,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a move into the past and keeps the time when nothing changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = callArgs();

        yield* plan(args);

        const past = yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(args.callId, 0),
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(args.callId, args.scheduledFor),
          ctx: FABIA_CTX,
        });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });

        expect(Exit.isFailure(past)).toBe(true);
        expect(call).toMatchObject({
          scheduledFor: new Date(args.scheduledFor),
          scheduleSequence: 0,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );
});

describe("[zero.client] renaming and answering a planned call between two people", () => {
  it.effect(
    "lets either person rename it, and nobody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = callArgs({ title: "Launch check-in" });

        yield* plan(args);
        yield* runMutator(callClientMutators.rename, {
          args: { callId: args.callId, title: "Launch go or no-go" },
          ctx: FABIA_CTX,
        });

        const byPartner = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });

        yield* runMutator(callClientMutators.rename, {
          args: { callId: args.callId, title: "" },
          ctx: BRUNO_CTX,
        });

        const cleared = yield* db.call.findUniqueOrThrow({ where: { id: args.callId } });
        const outsider = yield* runMutator(callClientMutators.rename, {
          args: { callId: args.callId, title: "Mine now" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const missing = yield* runMutator(callClientMutators.rename, {
          args: { callId: createId(), title: "Mine now" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        yield* runMutator(callClientMutators.cancel, {
          args: { callId: args.callId },
          ctx: BRUNO_CTX,
        });

        const afterCancel = yield* runMutator(callClientMutators.rename, {
          args: { callId: args.callId, title: "Too late" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(byPartner.title).toBe("Launch go or no-go");
        expect(cleared.title).toBeNull();
        expect(Exit.isFailure(outsider)).toBe(true);
        expect(outsider).toStrictEqual(missing);
        expect(afterCancel).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "A cancelled call can't be renamed" })),
        );
        expect((yield* db.call.findUniqueOrThrow({ where: { id: args.callId } })).title).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "takes the invited person's answer, asks again when the call moves, and refuses anyone else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = callArgs();
        const answer = () =>
          db.callParticipant.findUniqueOrThrow({
            where: { id: args.partnerParticipantId },
            select: { rsvp: true, rsvpSource: true },
          });

        yield* plan(args);
        yield* runMutator(callClientMutators.rsvp, {
          args: { callId: args.callId, response: "going" },
          ctx: FABIA_CTX,
        });

        const answered = yield* answer();
        const organiser = yield* runMutator(callClientMutators.rsvp, {
          args: { callId: args.callId, response: "going" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const outsider = yield* runMutator(callClientMutators.rsvp, {
          args: { callId: args.callId, response: "declined" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        const missing = yield* runMutator(callClientMutators.rsvp, {
          args: { callId: createId(), response: "declined" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        yield* runMutator(callClientMutators.reschedule, {
          args: moveArgs(args.callId, args.scheduledFor + DAY_MS),
          ctx: BRUNO_CTX,
        });

        const afterMove = yield* answer();

        expect(answered).toStrictEqual({ rsvp: "going", rsvpSource: "app" });
        expect(organiser).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only invited members can answer this invitation",
            }),
          ),
        );
        expect(Exit.isFailure(outsider)).toBe(true);
        expect(outsider).toStrictEqual(missing);
        expect(afterMove).toStrictEqual({ rsvp: null, rsvpSource: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );

  it.effect(
    "takes no answer for a ringing call",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* ring(callId);

        const answered = yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(answered).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );
});

describe("[zero.query] calls.upcomingForMember with a planned call between two people", () => {
  it.effect(
    "lists it for both people, with who is in it, and for nobody else",
    Effect.fn(
      function* () {
        const planned = callArgs({ title: "Launch check-in" });
        const farOff = callArgs({ scheduledFor: Date.now() + 30 * DAY_MS });
        const ringingId = createId();
        const window = { nowMs: Date.now() - DAY_MS, untilMs: Date.now() + 7 * DAY_MS };
        const upcoming = (ctx: typeof BRUNO_CTX) =>
          runZQL(callQueries.upcomingForMember.fn({ args: window, ctx }));

        yield* plan(planned);
        yield* plan(farOff);
        yield* ring(ringingId);

        const forOrganiser = yield* upcoming(BRUNO_CTX);
        const forPartner = yield* upcoming(FABIA_CTX);
        const forOutsider = yield* upcoming(AUSTIN_CTX);
        const mine = (rows: typeof forOrganiser) =>
          rows.filter(({ dmMemberAId }) => dmMemberAId !== null);

        expect(mine(forOrganiser).map(({ id }) => id)).toStrictEqual([planned.callId]);
        expect(mine(forPartner).map(({ id }) => id)).toStrictEqual([planned.callId]);
        expect(mine(forOutsider)).toStrictEqual([]);
        expect(mine(forPartner)[0]).toMatchObject({
          title: "Launch check-in",
          postId: null,
          teamId: null,
        });
        expect(
          mine(forPartner)[0]
            ?.participants.map(({ memberId }) => memberId)
            .sort(),
        ).toStrictEqual([BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    TEST_TIMEOUT,
  );
});
