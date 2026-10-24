import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Either, Layer, Option, Ref, TestClock } from "effect";
import { AddJobError } from "#exports/errors/index";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { circleAgentModeTraits } from "./modes";
import { checkBackDue, checkBackOffered, ScheduleCheckBackLive } from "./scheduleCheckBack";
import { CircleAgentToolTurn } from "./toolkitTypes";
import { circleAgentSourceKey, claimTurn, listActions } from "./turnState";
import { makeCircleAgentWriteLedger } from "./writeLedger";

const TEST_TIMEOUT = { timeout: 30_000 };

const NOW = Date.parse("2026-09-29T15:00:00.000Z");

const POST_ID = testPostId(0);

const THREAD_ROOT_ID = "thread-root-check-back";

const TestLayer = createAllDbsLayer({ seed: true });

interface ScheduledCheckBack {
  readonly checkBackId: string;
  readonly delay: Duration.Duration;
}

const checkBackServices = Effect.fn("test.checkBackServices")(function* (
  replyId: string,
  threadRootId: string | null = THREAD_ROOT_ID,
) {
  const scheduled = yield* Ref.make<ReadonlyArray<ScheduledCheckBack>>([]);
  const turn = yield* claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId }),
    organizationId: REINTERSECT_ORG_ID,
    postId: POST_ID,
    sourceReplyId: replyId,
    threadRootId,
    triggeredByMemberId: BRUNO_MEMBER_ID,
    trigger: "explicit",
  });
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, {
      memberId: BRUNO_MEMBER_ID,
      orgId: REINTERSECT_ORG_ID,
      userId: BRUNO_USER_ID,
    }),
    Layer.succeed(CircleAgentWriteLedger, yield* makeCircleAgentWriteLedger(turn.id)),
    Layer.succeed(CircleAgentToolTurn, {
      turnId: turn.id,
      organizationId: REINTERSECT_ORG_ID,
      postId: POST_ID,
      circleId: FRENS_TEAM_ID,
      threadRootId,
      promiseReplyId: `promise-${replyId}`,
      timeZone: "Europe/Dublin",
    }),
    Layer.succeed(CircleAgentCheckBackScheduling, {
      scheduleCheckBack: (options) => Ref.update(scheduled, Array.append(options)),
      scheduleCheckBackAfterBusyThread: () => Effect.die("a check back retry is not expected"),
      scheduleVideoWait: () => Effect.die("a video wait is not expected"),
    }),
  );

  return { turn, layer, scheduled };
});

describe("checkBackDue", () => {
  const due = (at: string) => checkBackDue({ at, timeZone: "Europe/Dublin", now: NOW });

  it("reads the time in the asker's zone", () => {
    expect(Either.map(due("2026-10-02T09:00"), (date) => date.toISOString())).toEqual(
      Either.right("2026-10-02T08:00:00.000Z"),
    );
  });

  it("keeps a check back between 10 minutes and 30 days ahead", () => {
    expect(Either.isLeft(due("2026-09-29T16:05"))).toBe(true);
    expect(Either.isRight(due("2026-09-29T16:10"))).toBe(true);
    expect(Either.isRight(due("2026-10-29T14:59"))).toBe(true);
    expect(Either.isLeft(due("2026-10-29T15:01"))).toBe(true);
    expect(Either.isLeft(due("next Friday"))).toBe(true);
  });
});

describe("ScheduleCheckBack", () => {
  it.effect(
    "writes the check back, cancels the older one in the thread and delays the job",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(NOW);

        const first = yield* checkBackServices("reply-first");
        const second = yield* checkBackServices("reply-second");

        yield* ScheduleCheckBackLive({ at: "2026-10-01T09:00", about: "the rollback" }).pipe(
          Effect.provide(first.layer),
        );
        const result = yield* ScheduleCheckBackLive({
          at: "2026-10-02T09:00",
          about: "whether Theo shared the plan",
        }).pipe(Effect.provide(second.layer));
        const rows = yield* db.circleAgentCheckBack.findMany({
          where: { postId: POST_ID, threadRootId: THREAD_ROOT_ID },
          orderBy: { dueAt: "asc" },
        });
        const scheduled = yield* Ref.get(second.scheduled);
        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_agent_check_back_scheduled",
        );

        expect(result.scheduled).toBe(true);
        expect(result.at).toContain("Friday");
        expect(rows).toMatchObject([
          { status: "cancelled", about: "the rollback" },
          {
            status: "pending",
            about: "whether Theo shared the plan",
            requestedByMemberId: BRUNO_MEMBER_ID,
            promiseReplyId: "promise-reply-second",
            dueAt: new Date("2026-10-02T08:00:00.000Z"),
          },
        ]);
        expect(scheduled).toEqual([
          {
            checkBackId: rows[1]?.id,
            delay: Duration.millis(Date.parse("2026-10-02T08:00:00.000Z") - NOW),
          },
        ]);
        expect(captured).toHaveLength(2);
        expect(yield* listActions(second.turn.id)).toMatchObject([
          { kind: "checkBack", status: "succeeded" },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps the older check back when the new one cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const first = yield* checkBackServices("reply-kept");
        const second = yield* checkBackServices("reply-unscheduled");
        const failingScheduling = Layer.succeed(CircleAgentCheckBackScheduling, {
          scheduleCheckBack: () =>
            Effect.fail(
              new AddJobError({ jobId: "circle-agent-check-back", originalError: Option.none() }),
            ),
          scheduleCheckBackAfterBusyThread: () => Effect.die("a check back retry is not expected"),
          scheduleVideoWait: () => Effect.die("a video wait is not expected"),
        });

        yield* ScheduleCheckBackLive({ at: "2026-10-01T09:00", about: "the rollback" }).pipe(
          Effect.provide(first.layer),
        );
        const refused = yield* Effect.flip(
          ScheduleCheckBackLive({ at: "2026-10-02T09:00", about: "the plan" }).pipe(
            Effect.provide(Layer.merge(second.layer, failingScheduling)),
          ),
        );
        const rows = yield* db.circleAgentCheckBack.findMany({
          where: { postId: POST_ID, threadRootId: THREAD_ROOT_ID },
          orderBy: { dueAt: "asc" },
        });

        expect(refused.message).toContain("could not be scheduled");
        expect(rows).toMatchObject([
          { status: "pending", about: "the rollback" },
          { status: "cancelled", about: "the plan" },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps a top-level promise's check back in the promise's own thread",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { layer } = yield* checkBackServices("reply-top", null);

        yield* ScheduleCheckBackLive({ at: "2026-10-01T09:00", about: "the rollback" }).pipe(
          Effect.provide(layer),
        );

        expect(
          yield* db.circleAgentCheckBack.findFirstOrThrow({
            where: { promiseReplyId: "promise-reply-top" },
          }),
        ).toMatchObject({ threadRootId: "promise-reply-top", status: "pending" });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a time that is too soon before touching the ledger",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const { turn, layer, scheduled } = yield* checkBackServices("reply-soon");
        const refused = yield* Effect.flip(
          ScheduleCheckBackLive({ at: "2026-09-29T16:05", about: "the rollback" }).pipe(
            Effect.provide(layer),
          ),
        );

        expect(refused.message).toContain("at least 10 minutes");
        expect(yield* listActions(turn.id)).toEqual([]);
        expect(yield* Ref.get(scheduled)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("checkBackOffered", () => {
  it("never offers a check back from inside a check back", () => {
    expect(checkBackOffered(circleAgentModeTraits("explicit"))).toBe(true);
    expect(checkBackOffered(circleAgentModeTraits("implicit"))).toBe(true);
    expect(checkBackOffered(circleAgentModeTraits("checkBack"))).toBe(false);
    expect(checkBackOffered(circleAgentModeTraits("watch"))).toBe(false);
  });
});
