import type { JobState } from "bullmq";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { GetQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { loadUnpromptedHint, REPLY_HINT_WAIT } from "./unpromptedHint";
import { UnpromptedAnchor } from "./unpromptedTypes";

const POST_ID = "post-hint";

const QUESTION_ID = "reply-question";

const QUESTION_AT = new Date("2026-10-23T09:00:00.000Z");

const HINT_JOB_ID = `answer-reply-question-reply-hint-${QUESTION_ID}-${QUESTION_AT.getTime()}`;

const RUNBOOK = "https://app.test/circles/payments/conversation/post-runbook";

const ANSWER = "Mastercard gives 45 days from the chargeback date to submit evidence.";

const PAYLOAD: CircleAgentUnpromptedTurnPayload = {
  organizationId: "org-hint",
  circleId: "circle-hint",
  sourceKey: "detection-hint",
  anchor: UnpromptedAnchor.Thread({ postId: POST_ID, anchorMessageId: Option.some(QUESTION_ID) }),
  origin: {
    _tag: "Proactive",
    lane: "ambient",
    scene: "who_knows",
    detectionId: "detection-hint",
    anchorMessageId: QUESTION_ID,
    connectionMemberId: null,
  },
  connectionMemberId: Option.none(),
};

interface HintRowFixture {
  readonly replyId: string;
  readonly status: "answered" | "none" | "failed";
  readonly answer: string | null;
  readonly citations: unknown;
}

const ANSWERED: HintRowFixture = {
  replyId: QUESTION_ID,
  status: "answered",
  answer: ANSWER,
  citations: [
    {
      kind: "decision",
      decisionId: "decision-1",
      postId: "post-runbook",
      teamSlug: "payments",
      title: "Chargeback deadlines",
      permalink: RUNBOOK,
    },
    {
      kind: "memory",
      memoryId: "memory-1",
      memoryKind: "knowledge",
      text: "Mastercard allows 45 days for evidence.",
      recordedOn: 0,
      sourceLabel: "Chargeback runbook review",
      permalink: null,
    },
  ],
};

interface HarnessOptions {
  readonly reads: ReadonlyArray<ReadonlyArray<HintRowFixture>>;
  readonly jobState: Option.Option<JobState>;
  readonly queueDown?: boolean;
}

const harness = ({ reads, jobState, queueDown = false }: HarnessOptions) => {
  const hintReads: Array<number> = [];
  const askedJobIds: Array<string> = [];
  const prisma = Layer.succeed(PrismaService, {
    teamMessageBoardPostComment: {
      findMany: () => Effect.sync(() => [{ id: QUESTION_ID, createdAt: QUESTION_AT }]),
    },
    postReplyHint: {
      findMany: () =>
        Effect.sync(() => {
          hintReads.push(hintReads.length);

          return reads[Math.min(hintReads.length, reads.length) - 1] ?? [];
        }),
    },
  } as never);
  const queue = {
    getJob: (id: string) => {
      askedJobIds.push(id);

      return Promise.resolve(
        Option.getOrUndefined(
          Option.map(jobState, (state) => ({ getState: () => Promise.resolve(state) })),
        ),
      );
    },
  };
  const jobs = Layer.succeed(BackgroundJobs, {
    getQueue: (jobId: string) =>
      queueDown
        ? Effect.fail(new GetQueueError({ jobId, originalError: Option.none() }))
        : Effect.succeed(queue),
  } as never);

  return { layer: Layer.merge(prisma, jobs), hintReads, askedJobIds };
};

const load = (payload = PAYLOAD) => loadUnpromptedHint({ payload, asOf: QUESTION_AT });

describe("loadUnpromptedHint", () => {
  it.effect("returns at once with no hint when no hint job is pending", () => {
    const test = harness({ reads: [[]], jobState: Option.some("completed") });

    return Effect.gen(function* () {
      expect(yield* load()).toStrictEqual(Option.none());
      expect(test.hintReads).toHaveLength(1);
      expect(test.askedJobIds).toStrictEqual([HINT_JOB_ID]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns at once when the message never had a hint job", () => {
    const test = harness({ reads: [[]], jobState: Option.none() });

    return Effect.gen(function* () {
      expect(yield* load()).toStrictEqual(Option.none());
      expect(test.hintReads).toHaveLength(1);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "loads an answered hint word for word, with its sources, without asking the queue",
    () => {
      const test = harness({ reads: [[ANSWERED]], jobState: Option.some("active") });

      return Effect.gen(function* () {
        expect(yield* load()).toStrictEqual(
          Option.some({
            answer: ANSWER,
            sources: [
              { label: "Decision: Chargeback deadlines", link: Option.some(RUNBOOK) },
              { label: "Chargeback runbook review", link: Option.none() },
            ],
          }),
        );
        expect(test.askedJobIds).toStrictEqual([]);
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("ignores a hint that found no answer", () => {
    const test = harness({
      reads: [[{ ...ANSWERED, status: "none", answer: null }]],
      jobState: Option.some("completed"),
    });

    return Effect.gen(function* () {
      expect(yield* load()).toStrictEqual(Option.none());
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("waits for a hint that is still being generated and loads it when it lands", () => {
    const test = harness({ reads: [[], [], [ANSWERED]], jobState: Option.some("active") });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(load());

      yield* TestClock.adjust(REPLY_HINT_WAIT);

      const hint = yield* Fiber.join(fiber);

      expect(Option.map(hint, ({ answer }) => answer)).toStrictEqual(Option.some(ANSWER));
      expect(test.hintReads).toHaveLength(3);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("gives up after the wait bound when the hint never lands", () => {
    const test = harness({ reads: [[]], jobState: Option.some("waiting") });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(load());

      yield* TestClock.adjust(Duration.sum(REPLY_HINT_WAIT, Duration.seconds(10)));

      const hint = yield* Fiber.join(fiber);

      expect(hint).toStrictEqual(Option.none());
      expect(test.hintReads.length).toBeGreaterThan(1);
      expect(test.hintReads.length).toBeLessThanOrEqual(Duration.toSeconds(REPLY_HINT_WAIT) * 2);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("goes on without waiting when the queue can't be read", () => {
    const test = harness({ reads: [[]], jobState: Option.some("active"), queueDown: true });

    return Effect.gen(function* () {
      expect(yield* load()).toStrictEqual(Option.none());
      expect(test.hintReads).toHaveLength(1);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never waits on a routine turn", () => {
    const test = harness({ reads: [[ANSWERED]], jobState: Option.some("active") });

    return Effect.gen(function* () {
      const routine = yield* load({
        ...PAYLOAD,
        anchor: UnpromptedAnchor.NewMessage({ teamId: PAYLOAD.circleId }),
        origin: { _tag: "Routine", routineId: "routine-1", plannedAt: 0 },
      });

      expect(routine).toStrictEqual(Option.none());
      expect(test.hintReads).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
