import type { CallSchedulingService } from "#calls/scheduling";
import type { NudgeDecision } from "./nudgeGate";
import { describe, expect, it } from "@effect/vitest";
import { claimNudge, nudgeSpent } from "@reintersect/effect/calls";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Deferred, Effect, Fiber, Layer, Option } from "effect";
import { CallScheduling } from "#calls/scheduling";
import { AddNotificationError } from "#exports/errors/index";
import {
  CallSchedulingTest,
  CallSchedulingTestLayer,
  callSchedulingNoop,
} from "#testFixtures/callScheduling";
import { sendNudges } from "./nudge";

const CALL_ID = "call_nudge_worker_1";

const nudge = (memberId: string, away = false): NudgeDecision => ({
  memberId,
  firstName: memberId,
  entity: "pricing page",
  quote: "So we agree, the pricing page ships on Friday.",
  reason: "topic",
  away,
});

const TestLayer = Layer.mergeAll(RedisTestLayer, CallSchedulingTestLayer);

const FailingScheduling = Layer.succeed(CallScheduling, {
  ...callSchedulingNoop,
  scheduleNudge: () => Effect.fail(new AddNotificationError({ originalError: Option.none() })),
} satisfies CallSchedulingService);

describe("sendNudges", () => {
  it.effect("claims each member's budget and schedules one nudge each", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      const sent = yield* sendNudges({
        callId: CALL_ID,
        nudges: [nudge("mem_nadia"), nudge("mem_omar", true)],
      });

      expect(sent.map(({ memberId }) => memberId)).toStrictEqual(["mem_nadia", "mem_omar"]);
      expect(yield* scheduling.getScheduled).toStrictEqual([
        {
          kind: "nudge",
          options: {
            callId: CALL_ID,
            memberId: "mem_nadia",
            reason: "topic",
            entity: "pricing page",
            quote: "So we agree, the pricing page ships on Friday.",
            askedByMemberId: null,
            whileAway: false,
          },
        },
        {
          kind: "nudge",
          options: expect.objectContaining({ memberId: "mem_omar", whileAway: true }),
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("sends nothing to a member whose budget is already spent this call", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      yield* claimNudge({ callId: CALL_ID, memberId: "mem_nadia" });

      const sent = yield* sendNudges({ callId: CALL_ID, nudges: [nudge("mem_nadia")] });

      expect(sent).toStrictEqual([]);
      expect(yield* scheduling.getScheduled).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("sends one nudge when two minutes race for the same member", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      const [first, second] = yield* Effect.all(
        [
          sendNudges({ callId: CALL_ID, nudges: [nudge("mem_nadia")] }),
          sendNudges({ callId: CALL_ID, nudges: [nudge("mem_nadia")] }),
        ],
        { concurrency: "unbounded" },
      );

      expect(first.length + second.length).toBe(1);
      expect(yield* scheduling.getScheduled).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hands the budget back when the minute is cut off while scheduling", () =>
    Effect.gen(function* () {
      const scheduling = yield* Deferred.make<void>();
      const hangingScheduling = Layer.succeed(CallScheduling, {
        ...callSchedulingNoop,
        scheduleNudge: () =>
          Deferred.succeed(scheduling, undefined).pipe(Effect.zipRight(Effect.never)),
      } satisfies CallSchedulingService);

      const fiber = yield* sendNudges({ callId: CALL_ID, nudges: [nudge("mem_nadia")] }).pipe(
        Effect.provide(hangingScheduling),
        Effect.fork,
      );

      yield* Deferred.await(scheduling);
      yield* Fiber.interrupt(fiber);

      expect(yield* nudgeSpent({ callId: CALL_ID, memberId: "mem_nadia" })).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("hands the budget back when the notification cannot be scheduled", () =>
    Effect.gen(function* () {
      const sent = yield* sendNudges({ callId: CALL_ID, nudges: [nudge("mem_nadia")] });

      expect(sent).toStrictEqual([]);
      expect(yield* nudgeSpent({ callId: CALL_ID, memberId: "mem_nadia" })).toBe(false);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, FailingScheduling))),
  );
});
