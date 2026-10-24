import type { CircleAgentTriggered, ScheduleReplyAssistanceOptions } from "#circleAgent/types";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { type Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { scheduleCircleAgentTurn, scheduleReplyAssistance } from "#circleAgent/schedule";

const POST_ID = "post-1";
const REPLY_ID = "reply-1";
const ROOT_ID = "root-1";
const MEMBER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const UPDATED_AT = 1_700_000_000_000;

const posthogStub = (enabled: boolean) =>
  Layer.succeed(PosthogService, {
    isFeatureEnabled: () => Effect.succeed(enabled),
  } as unknown as Context.Tag.Service<typeof PosthogService>);

const TestLayers = Layer.mergeAll(BackgroundJobsTestLayer, posthogStub(true));

const assistance = (overrides: Partial<ScheduleReplyAssistanceOptions>) => ({
  trigger: Option.none<CircleAgentTriggered>(),
  member: MEMBER,
  postId: POST_ID,
  replyId: REPLY_ID,
  plainText: "Sounds good",
  updatedAt: UPDATED_AT,
  ...overrides,
});

const assistOutsideDevelopment = async (options: ScheduleReplyAssistanceOptions) => {
  vi.stubEnv("APP_ENV", "production");
  vi.resetModules();

  try {
    const [effect, schedule, jobs] = await Promise.all([
      import("effect"),
      import("#circleAgent/schedule"),
      import("@reintersect/background-jobs/test"),
    ]);

    return await effect.Effect.runPromise(
      effect.Effect.gen(function* () {
        const scheduled = yield* jobs.BackgroundJobsTest;

        yield* schedule.scheduleReplyAssistance(options);

        return yield* scheduled.getScheduledJobs;
      }).pipe(
        effect.Effect.provide(
          effect.Layer.mergeAll(jobs.BackgroundJobsTestLayer, posthogStub(false)),
        ),
      ),
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("scheduleCircleAgentTurn", () => {
  it.effect("keys a turn started by an opening post by the post", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;
      const payload = {
        postId: POST_ID,
        sourceReplyId: null,
        triggeredByMemberId: MEMBER.memberId,
        mode: "explicit" as const,
        repliesToId: null,
      };

      yield* scheduleCircleAgentTurn(payload);

      expect(yield* scheduled.getScheduledJobs).toStrictEqual([
        {
          jobId: "circle-agent-turn",
          payload,
          idempotencyKey: "circle-agent-post-post-1",
          options: { attempts: 2, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
        },
      ]);
    }).pipe(Effect.provide(TestLayers)),
  );

  it.effect("keys a turn started by a reply by the reply", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduleCircleAgentTurn({
        postId: POST_ID,
        sourceReplyId: REPLY_ID,
        triggeredByMemberId: MEMBER.memberId,
        mode: "implicit",
        repliesToId: ROOT_ID,
      });

      expect(
        (yield* scheduled.getScheduledJobs).map(({ idempotencyKey }) => idempotencyKey),
      ).toEqual(["circle-agent-reply-reply-1"]);
    }).pipe(Effect.provide(TestLayers)),
  );
});

describe("scheduleReplyAssistance", () => {
  it.effect("schedules the turn and no hint when the reply triggers the agent", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      const turnScheduled = yield* scheduleReplyAssistance(
        assistance({
          trigger: Option.some({ mode: "explicit", repliesToId: REPLY_ID }),
          plainText: "Reintersect, how long is the digest window?",
        }),
      );

      expect(turnScheduled).toBe(true);
      expect(yield* scheduled.getScheduledJobs).toMatchObject([
        {
          jobId: "circle-agent-turn",
          payload: {
            postId: POST_ID,
            sourceReplyId: REPLY_ID,
            triggeredByMemberId: MEMBER.memberId,
            mode: "explicit",
            repliesToId: REPLY_ID,
          },
          idempotencyKey: "circle-agent-reply-reply-1",
        },
      ]);
    }).pipe(Effect.provide(TestLayers)),
  );

  it.effect("schedules the hint for a question that does not trigger the agent", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      const turnScheduled = yield* scheduleReplyAssistance(
        assistance({ plainText: "How long is the digest window?" }),
      );

      expect(turnScheduled).toBe(false);
      expect(yield* scheduled.getScheduledJobs).toMatchObject([
        {
          jobId: "answer-reply-question",
          payload: { replyId: REPLY_ID },
          idempotencyKey: `reply-hint-${REPLY_ID}-${UPDATED_AT}`,
        },
      ]);
    }).pipe(Effect.provide(TestLayers)),
  );

  it.effect("schedules nothing for a statement that does not trigger the agent", () =>
    Effect.gen(function* () {
      const scheduled = yield* BackgroundJobsTest;

      const turnScheduled = yield* scheduleReplyAssistance(assistance({}));

      expect(turnScheduled).toBe(false);
      expect(yield* scheduled.getScheduledJobs).toEqual([]);
    }).pipe(Effect.provide(TestLayers)),
  );

  it("falls back to the hint when the flag is off", async () => {
    const jobs = await assistOutsideDevelopment(
      assistance({
        trigger: Option.some({ mode: "explicit", repliesToId: REPLY_ID }),
        plainText: "Reintersect, how long is the digest window?",
      }),
    );

    expect(jobs.map(({ jobId }) => jobId)).toEqual(["answer-reply-question"]);
  });

  it("schedules nothing for a triggering statement when the flag is off", async () => {
    const jobs = await assistOutsideDevelopment(
      assistance({ trigger: Option.some({ mode: "implicit", repliesToId: ROOT_ID }) }),
    );

    expect(jobs).toEqual([]);
  });
});
