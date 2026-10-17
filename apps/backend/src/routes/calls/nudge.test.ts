import type { Context } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CallSchedulerLive, CallScheduling } from "@reintersect/background-jobs";
import { AddNotificationError, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { nudgeSpent } from "@reintersect/effect/calls";
import { RedisError, RedisSetCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Deferred, Effect, Either, Fiber, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  CallRoutesTestLayer,
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  seedCall,
} from "./callTestFixtures";
import { nudgeCallMember } from "./nudge";

const state = vi.hoisted(() => ({ liveEnabled: true, memoryEnabled: true }));

vi.mock("#callsLiveFlag", async () => {
  const effect = await import("effect");

  return { callsLiveEnabled: () => effect.Effect.sync(() => state.liveEnabled) };
});

vi.mock("@reintersect/background-jobs/memory", async (importOriginal) => {
  const effect = await import("effect");
  const original = await importOriginal<typeof import("@reintersect/background-jobs/memory")>();

  return { ...original, memoryEnabled: () => effect.Effect.sync(() => state.memoryEnabled) };
});

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(CallRoutesTestLayer));

type ScheduleNudge = Context.Tag.Service<typeof CallScheduling>["scheduleNudge"];

const provideWithNudges =
  (scheduleNudge: ScheduleNudge) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(
        callRoutesTestLayer({
          scheduling: Layer.effect(
            CallScheduling,
            Effect.map(CallScheduling, (live) => ({ ...live, scheduleNudge })),
          ).pipe(Layer.provide(CallSchedulerLive)),
        }),
      ),
    );

const unreachableRedis = Layer.succeed(RedisClientService, {
  setIfAbsent: () =>
    Effect.fail(
      new RedisError({
        cause: new RedisSetCause({ message: "unavailable", originalError: Option.none() }),
      }),
    ),
} as unknown as RedisClientService);

const brunoBudget = (callId: string) => ({ callId, memberId: BRUNO_MEMBER_ID });

interface SeedMemberOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly present: boolean;
}

const seedMember = Effect.fn("test.seedNudgeMember")(function* ({
  callId,
  memberId,
  present,
}: SeedMemberOptions) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present },
  });
});

const seedLiveCallWithFabia = Effect.fn("test.seedLiveCallWithFabia")(function* () {
  const callId = createId();

  yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
  yield* seedMember({ callId, memberId: FABIA_MEMBER_ID, present: true });

  return callId;
});

const scheduledNudges = NotificationsTest.pipe(
  Effect.flatMap(({ getScheduledNotifications }) => getScheduledNotifications),
  Effect.map((scheduled) => scheduled.filter(({ id }) => id === "call-nudge")),
);

describe("nudgeCallMember", () => {
  beforeEach(() => {
    state.liveEnabled = true;
    state.memoryEnabled = true;
  });

  it.effect("asks an absent circle member to join once, as the member who asked", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const answer = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      });
      const again = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);
      const scheduled = yield* scheduledNudges;

      expect(answer).toStrictEqual({ status: "sent" });
      expect(again).toMatchObject({
        _tag: "CallNudgeAlreadySentError",
        callId,
        memberId: BRUNO_MEMBER_ID,
      });
      expect(scheduled).toStrictEqual([
        expect.objectContaining({
          payload: {
            callId,
            memberId: BRUNO_MEMBER_ID,
            reason: "asked",
            entity: null,
            quote: null,
            askedByMemberId: FABIA_MEMBER_ID,
            whileAway: false,
          },
          actorId: FABIA_MEMBER_ID,
        }),
      ]);
    }).pipe(provide),
  );

  it.effect("lets exactly one of two racing asks through", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const answers = yield* Effect.all(
        [
          nudgeCallMember({ auth: FABIA_AUTH, callId, memberId: BRUNO_MEMBER_ID }).pipe(
            Effect.either,
          ),
          nudgeCallMember({ auth: FABIA_AUTH, callId, memberId: BRUNO_MEMBER_ID }).pipe(
            Effect.either,
          ),
        ],
        { concurrency: "unbounded" },
      );

      expect(answers.filter(Either.isRight)).toHaveLength(1);
      expect(answers.filter(Either.isLeft).map(({ left }) => left._tag)).toStrictEqual([
        "CallNudgeAlreadySentError",
      ]);
    }).pipe(provide),
  );

  it.effect("refuses a target who is already in the call", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      yield* seedMember({ callId, memberId: AUSTIN_MEMBER_ID, present: true });

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: AUSTIN_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CallNudgeTargetInvalidError",
        memberId: AUSTIN_MEMBER_ID,
        reason: "present",
      });
    }).pipe(provide),
  );

  it.effect("refuses a target who is not an active member of the call's circle", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: "member_elsewhere",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallNudgeTargetInvalidError", reason: "notMember" });
      expect(yield* scheduledNudges).toStrictEqual([]);
    }).pipe(provide),
  );

  it.effect("refuses a member who is not in the call", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notAllowed" });
    }).pipe(provide),
  );

  it.effect("refuses while the calls live flag is off", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      state.liveEnabled = false;

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notAllowed" });
      expect(yield* scheduledNudges).toStrictEqual([]);
    }).pipe(provide),
  );

  it.effect("refuses while agent memory is off for the workspace", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      state.memoryEnabled = false;

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", reason: "notAllowed" });
      expect(yield* scheduledNudges).toStrictEqual([]);
      expect(yield* nudgeSpent(brunoBudget(callId))).toBe(false);
    }).pipe(provide),
  );

  it.effect("answers 503 and hands the budget back when the nudge cannot be scheduled", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ServiceUnavailable");
      expect(yield* nudgeSpent(brunoBudget(callId))).toBe(false);
    }).pipe(
      provideWithNudges(() =>
        Effect.fail(new AddNotificationError({ originalError: Option.none() })),
      ),
    ),
  );

  it.effect("hands the budget back when the ask is cut off while scheduling", () => {
    const scheduling = Effect.runSync(Deferred.make<void>());

    return Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const fiber = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.fork);

      yield* Deferred.await(scheduling);
      yield* Fiber.interrupt(fiber);

      expect(yield* nudgeSpent(brunoBudget(callId))).toBe(false);
    }).pipe(
      provideWithNudges(() =>
        Deferred.succeed(scheduling, undefined).pipe(Effect.zipRight(Effect.never)),
      ),
    );
  });

  it.effect("answers 503 when the nudge budget cannot be read", () =>
    Effect.gen(function* () {
      const callId = yield* seedLiveCallWithFabia();

      const error = yield* nudgeCallMember({
        auth: FABIA_AUTH,
        callId,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.provide(unreachableRedis), Effect.flip);

      expect(error._tag).toBe("ServiceUnavailable");
      expect(yield* scheduledNudges).toStrictEqual([]);
    }).pipe(provide),
  );
});
