import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Clock, Effect, Equal, Exit, Record } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { callServerMutators } from "#mutations/server/calls";

const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

interface ConnectAllHandsOptions {
  readonly own: ConnectPeerStatus;
  readonly host: ConnectPeerStatus;
}

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* ({
  own,
  host,
}: ConnectAllHandsOptions) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "host",
        status: host,
        teamId: host === "gone" ? null : FRENS_TEAM_ID,
        displayName: "Northwind",
      },
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "peer",
        status: own,
        teamId: ALL_HANDS_TEAM_ID,
        displayName: "Reintersect",
      },
    ],
  });
});

const scheduleCall = (callId: string, scheduledFor: number) =>
  runMutator(callServerMutators.create, {
    args: {
      callId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      mode: "scheduled",
      scheduledFor,
      invitees: [{ participantId: createId(), memberId: FABIA_MEMBER_ID }],
      inviteEmails: ["guest@example.com"],
    },
    ctx: austinCtx,
  });

const startInstantCall = (callId: string) =>
  runMutator(callServerMutators.create, {
    args: {
      callId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      mode: "instant",
      scheduledFor: null,
      invitees: [],
      inviteEmails: [],
    },
    ctx: austinCtx,
  });

const seedScheduledCall = Effect.fn("test.seedScheduledCall")(function* () {
  const db = yield* PrismaService;

  const callId = createId();
  const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

  yield* scheduleCall(callId, scheduledFor);
  yield* db.callInvite.updateMany({ where: { callId }, data: { sentAt: new Date(0) } });

  return { callId, scheduledFor };
});

const sideEffectCounts = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;
  const notifications = yield* NotificationsTest;
  const posthog = yield* PosthogTest;

  return {
    jobs: (yield* jobs.getScheduledJobs).length,
    notifications: (yield* notifications.getScheduledNotifications).length,
    events: (yield* posthog.getCapturedEvents).length,
  };
});

describe("[zero.server] call writes in connected circles", () => {
  it.live.each([
    { own: "active", host: "active" },
    { own: "disconnected", host: "active" },
    { own: "active", host: "disconnected" },
    { own: "active", host: "gone" },
  ] as const)("cancels a scheduled call in a peer copy (own $own, host $host)", (peers) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { callId } = yield* seedScheduledCall();

      yield* connectAllHandsAsPeer(peers);

      const result = yield* callServerMutators.cancel
        .effect({ args: { callId }, ctx: austinCtx })
        .pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.succeed(undefined));
      expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
        status: "cancelled",
      });
    }).pipe(
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses the replayed call writes in a disconnected peer copy without deferring side effects",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { callId, scheduledFor } = yield* seedScheduledCall();
        const endedId = createId();
        const newCallId = createId();

        yield* startInstantCall(endedId);
        yield* db.call.update({ where: { id: endedId }, data: { status: "ended" } });
        yield* connectAllHandsAsPeer({ own: "disconnected", host: "active" });

        const before = yield* sideEffectCounts;
        const results = yield* Effect.all({
          create: scheduleCall(newCallId, scheduledFor).pipe(Effect.exit),
          invite: runMutator(callServerMutators.invite, {
            args: {
              callId,
              members: [],
              emails: [{ inviteId: createId(), email: "new@example.com" }],
            },
            ctx: austinCtx,
          }).pipe(Effect.exit),
          reschedule: runMutator(callServerMutators.reschedule, {
            args: {
              callId,
              eventId: createUlid(scheduledFor),
              scheduledFor: scheduledFor + TWO_HOURS_MS,
            },
            ctx: austinCtx,
          }).pipe(Effect.exit),
          rename: runMutator(callServerMutators.rename, {
            args: { callId, title: "Pricing review" },
            ctx: austinCtx,
          }).pipe(Effect.exit),
          rsvp: runMutator(callServerMutators.rsvp, {
            args: { callId, response: "going" },
            ctx: fabiaCtx,
          }).pipe(Effect.exit),
          shareRecap: runMutator(callServerMutators.shareRecap, {
            args: { callId: endedId, token: createId() },
            ctx: austinCtx,
          }).pipe(Effect.exit),
        });

        expect(Record.map(results, (exit) => Equal.equals(exit, READ_ONLY))).toStrictEqual({
          create: true,
          invite: true,
          reschedule: true,
          rename: true,
          rsvp: true,
          shareRecap: true,
        });
        expect(yield* db.call.findUnique({ where: { id: newCallId } })).toBeNull();
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          title: null,
          scheduledFor: new Date(scheduledFor),
          scheduleSequence: 0,
        });
        expect(
          (yield* db.call.findUniqueOrThrow({ where: { id: endedId } })).recapShareToken,
        ).toBeNull();
        expect(yield* sideEffectCounts).toStrictEqual(before);
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );
});
