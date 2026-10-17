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
import { Prisma } from "@reintersect/database/generatedClient";
import { postCounts, postCountsSelect, updateTeamHead } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Schema } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { CallNotScheduledError, callClientMutators } from "#mutations/calls";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const DAY_MS = 86_400_000;

const FUTURE_ACTIVITY_ID = createUlid(Date.UTC(2099, 0, 1));

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const rowCtid = Effect.fn("test.rowCtid")(function* (table: string, id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

interface ScheduleOptions {
  readonly callId: string;
  readonly participantId: string;
  readonly scheduledFor: number;
}

const scheduleWithFabia = ({ callId, participantId, scheduledFor }: ScheduleOptions) =>
  runMutator(callClientMutators.create, {
    args: {
      callId,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      mode: "scheduled",
      scheduledFor,
      durationMinutes: 30,
      timeZone: "Europe/Dublin",
      invitees: [{ participantId, memberId: FABIA_MEMBER_ID }],
      inviteEmails: [],
    },
    ctx: brunoCtx,
  });

describe("[zero.client] calls.reschedule", () => {
  it.effect(
    "leaves the circle and feed event untouched when their activity is already newer",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const scheduledFor = Date.now() + DAY_MS;
        const eventId = createUlid(Date.now());

        yield* scheduleWithFabia({ callId, participantId: createId(), scheduledFor });

        const feedEvent = yield* db.teamMessageBoardEvent.update({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          data: { activitySortPath: FUTURE_ACTIVITY_ID },
        });

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: FUTURE_ACTIVITY_ID },
        });

        const before = {
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID),
        };

        yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId, scheduledFor: scheduledFor + DAY_MS },
          ctx: brunoCtx,
        });

        expect({
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID),
        }).toStrictEqual(before);
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: eventId } }),
        ).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves the call, bumps the calendar sequence and asks everyone again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const participantId = createId();
        const scheduledFor = Date.now() + DAY_MS;

        yield* scheduleWithFabia({ callId, participantId, scheduledFor });
        yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: fabiaCtx,
        });
        const invite = yield* db.callInvite.create({
          data: {
            callId,
            email: "guest@example.com",
            invitedById: BRUNO_MEMBER_ID,
            rsvp: "maybe",
            rsvpAt: new Date(),
            rsvpSource: "email",
          },
        });

        const eventsBefore = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_DISCUSSION_POST_ID },
            select: postCountsSelect,
          }),
        );
        const eventId = createUlid(Date.now());

        yield* runMutator(callClientMutators.reschedule, {
          args: {
            callId,
            eventId,
            scheduledFor: scheduledFor + DAY_MS,
            durationMinutes: 45,
            timeZone: "America/New_York",
          },
          ctx: austinCtx,
        });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const participant = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: participantId },
        });
        const guest = yield* db.callInvite.findUniqueOrThrow({ where: { id: invite.id } });
        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: eventId },
        });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: eventId },
        });

        expect(call).toMatchObject({
          scheduledFor: new Date(scheduledFor + DAY_MS),
          durationMinutes: 45,
          timeZone: "America/New_York",
          scheduleSequence: 1,
          status: "scheduled",
        });
        expect(participant).toMatchObject({ rsvp: null, rsvpAt: null, rsvpSource: null });
        expect(guest).toMatchObject({ rsvp: null, rsvpAt: null, rsvpSource: null });
        expect(event).toMatchObject({
          kind: "callMoved",
          rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
          sortPath: eventId,
          actorMemberId: AUSTIN_MEMBER_ID,
          callId,
          callScheduledFor: new Date(scheduledFor + DAY_MS),
        });
        expect(counts.eventCount).toBe(eventsBefore.eventCount + 1);
        expect(activity).toMatchObject({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          actorId: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the length and answers when nothing changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const participantId = createId();
        const scheduledFor = Date.now() + DAY_MS;

        yield* scheduleWithFabia({ callId, participantId, scheduledFor });
        yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: fabiaCtx,
        });

        yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor },
          ctx: brunoCtx,
        });
        const unchanged = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const kept = yield* db.callParticipant.findUniqueOrThrow({ where: { id: participantId } });
        const noOpEvents = yield* db.teamMessageBoardPostEvent.count({
          where: { callId, kind: "callMoved" },
        });

        yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: scheduledFor + DAY_MS },
          ctx: brunoCtx,
        });
        const moved = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(unchanged.scheduleSequence).toBe(0);
        expect(kept.rsvp).toBe("going");
        expect(noOpEvents).toBe(0);
        expect(moved).toMatchObject({ durationMinutes: 30, scheduleSequence: 1 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a plain member, a past start and a call that is no longer scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const scheduledFor = Date.now() + DAY_MS;

        yield* scheduleWithFabia({ callId, participantId: createId(), scheduledFor });
        const byMember = yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: scheduledFor + DAY_MS },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const inThePast = yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: 1 },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        yield* db.call.update({ where: { id: callId }, data: { status: "live" } });
        const live = yield* runMutator(callClientMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: scheduledFor + DAY_MS },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(byMember).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the organizer or a circle admin can move this call",
            }),
          ),
        );
        expect(inThePast).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A scheduled call must start in the future",
              argumentName: "scheduledFor",
            }),
          ),
        );
        expect(live).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
