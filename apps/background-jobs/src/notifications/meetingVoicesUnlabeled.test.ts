import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Duration, Effect } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { scheduleVoicesNudge } from "#calls/refine/finish";
import { MeetingVoicesUnlabeledNotification } from "#notifications/meetingVoicesUnlabeled";
import { CallSchedulingTest } from "#testFixtures/callScheduling";

const notification = MeetingVoicesUnlabeledNotification as unknown as {
  readonly membersToNotify: (
    payload: { readonly callId: string },
    context: { readonly actorId: string | undefined },
  ) => Effect.Effect<string[], unknown, PrismaService>;
};

const seedVoice = Effect.fn("test.seedVoice")(function* (callId: string) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: "unknown",
    },
    select: { id: true },
  });
});

describe("meeting-voices-unlabeled", () => {
  it.effect("asks the meeting starter to name voices nobody named yet", () =>
    Effect.gen(function* () {
      yield* seedCall({ callId: "nudge-a" });
      yield* seedVoice("nudge-a");

      expect(
        yield* notification.membersToNotify({ callId: "nudge-a" }, { actorId: undefined }),
      ).toEqual([BRUNO_MEMBER_ID]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("skips a starter who is no longer an active member of the meeting's circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCall({ callId: "nudge-e" });
      yield* seedVoice("nudge-e");
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        data: { disabled: true },
      });

      expect(
        yield* notification.membersToNotify({ callId: "nudge-e" }, { actorId: undefined }),
      ).toEqual([]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("does nothing once every voice has a name", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCall({ callId: "nudge-b" });

      const voice = yield* seedVoice("nudge-b");

      yield* db.callParticipant.update({
        where: { id: voice.id },
        data: { voiceResolution: "labeled" },
      });

      expect(
        yield* notification.membersToNotify({ callId: "nudge-b" }, { actorId: undefined }),
      ).toEqual([]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("schedules the nudge two hours after the meeting ended", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      yield* seedCall({ callId: "nudge-c" });
      yield* seedVoice("nudge-c");
      yield* scheduleVoicesNudge("nudge-c");

      expect(yield* scheduling.getScheduled).toEqual([
        {
          kind: "voicesNudge",
          options: {
            callId: "nudge-c",
            delayMs: Date.parse("2026-09-22T10:10:00.000Z") + Duration.toMillis(Duration.hours(2)),
          },
        },
      ]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("schedules nothing for a meeting without unnamed voices", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      yield* seedCall({ callId: "nudge-d" });
      yield* scheduleVoicesNudge("nudge-d");

      expect(yield* scheduling.getScheduled).toEqual([]);
    }).pipe(Effect.provide(CallTestLayer)),
  );
});
