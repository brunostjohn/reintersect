import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CreateCallArgsSchema } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, Exit, Layer, Schema } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { CircleAgentCallCreatorLive } from "./callCreator";
import { CircleAgentCallCreation } from "./callTypes";
import { AgentWriteAccessLostError } from "./writeTypes";

const TEST_TIMEOUT = { timeout: 30_000 };

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const AUSTIN = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const ACCESS_LOST = Exit.fail(
  new AgentWriteAccessLostError({
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    memberId: AUSTIN_MEMBER_ID,
  }),
);

const testLayer = CircleAgentCallCreatorLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      BackgroundJobsTestLayer,
      NotificationsTestLayer,
    ),
  ),
);

const disconnectAllHandsCopy = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: {
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      },
    },
  });
});

const createScheduledCall = Effect.fn("test.createScheduledCall")(function* (callId: string) {
  const calls = yield* CircleAgentCallCreation;

  const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

  const args = yield* Schema.decodeUnknown(CreateCallArgsSchema)({
    callId,
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    teamId: ALL_HANDS_TEAM_ID,
    mode: "scheduled",
    scheduledFor,
    durationMinutes: 30,
    timeZone: "Europe/Dublin",
    title: "Retry budget review",
    invitees: [],
    inviteEmails: ["lena.brandt@northwind-freight.example"],
  });

  return yield* calls.createCall({ args, member: AUSTIN }).pipe(Effect.exit);
});

describe("CircleAgentCallCreatorLive", () => {
  it.live(
    "fails with access lost in a read-only connected copy and schedules nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const callId = createId();

        yield* disconnectAllHandsCopy;

        const result = yield* createScheduledCall(callId);

        expect(result).toStrictEqual(ACCESS_LOST);
        expect(yield* db.call.findUnique({ where: { id: callId } })).toBeNull();
        expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
        expect(yield* notifications.getScheduledNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.live(
    "still fails with access lost when the member can no longer see the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* createScheduledCall(callId);

        expect(result).toStrictEqual(ACCESS_LOST);
        expect(yield* db.call.findUnique({ where: { id: callId } })).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
