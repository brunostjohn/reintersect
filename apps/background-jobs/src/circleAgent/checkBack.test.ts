import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { ensureAgentActor } from "./actor";
import { runCircleAgentCheckBack } from "./checkBack";
import { CircleAgentCheckBackScheduling, circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { runCircleAgentCheckBackTurn } from "./turn";
import { CircleAgentWrites } from "./turnOutcomeTypes";
import { CircleAgentTurnSteps } from "./turnRunTypes";

vi.mock("./turn", () => ({ runCircleAgentCheckBackTurn: vi.fn() }));

const TEST_TIMEOUT = { timeout: 60_000 };

const MockedTurnLive = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(CircleAgentTurnSteps, {} as never),
  Layer.succeed(CircleAgentWrites, {} as never),
  Layer.succeed(CircleAgentCheckBackScheduling, {} as never),
  Layer.succeed(RedisClientService, {} as never),
);

const POST_ID = testPostId(0);

const CHECK_BACK_ID = "check-back-1";

const PROMISE_REPLY_ID = "promise-reply";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedCheckBack = (status: "pending" | "cancelled", withPromise: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* ensureAgentActor;
    yield* Effect.when(
      db.teamMessageBoardPostComment.create({
        data: {
          id: PROMISE_REPLY_ID,
          postId: POST_ID,
          content: doc("I'll check back Friday."),
          authorId: CIRCLE_AGENT_ACTOR_ID,
        },
      }),
      () => withPromise,
    );
    yield* db.circleAgentCheckBack.create({
      data: {
        id: CHECK_BACK_ID,
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        requestedByMemberId: BRUNO_MEMBER_ID,
        promiseReplyId: PROMISE_REPLY_ID,
        about: "whether the plan landed",
        dueAt: new Date("2026-10-02T08:00:00.000Z"),
        status,
      },
    });
  });

const answeredTurn = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentTurn.create({
    data: {
      sourceKey: circleAgentCheckBackSourceKey(CHECK_BACK_ID),
      organizationId: REINTERSECT_ORG_ID,
      postId: POST_ID,
      sourceReplyId: PROMISE_REPLY_ID,
      triggeredByMemberId: BRUNO_MEMBER_ID,
      trigger: "checkBack",
      status: "completed",
      outcome: "answer",
      agentReplyId: "nudge-reply",
      runConversationId: "run-conversation",
      chatConversationId: "chat-conversation",
      decisionRunId: "decision-run",
      resultDecisionId: "result-decision",
    },
  }),
);

const firedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filter(
    yield* posthog.getCapturedEvents,
    ({ event }) => event === "circle_agent_check_back_fired",
  );
});

const checkBackStatus = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentCheckBack.findUniqueOrThrow({ where: { id: CHECK_BACK_ID } }),
);

describe("runCircleAgentCheckBack", () => {
  beforeEach(() => {
    vi.mocked(runCircleAgentCheckBackTurn).mockReset();
  });

  it.effect(
    "runs the turn, marks the check back done and records the nudge",
    () =>
      Effect.gen(function* () {
        vi.mocked(runCircleAgentCheckBackTurn).mockImplementation(
          () => answeredTurn.pipe(Effect.as("settled")) as never,
        );

        yield* seedCheckBack("pending", true);
        yield* runCircleAgentCheckBack({ checkBackId: CHECK_BACK_ID });

        const row = yield* checkBackStatus;
        const fired = yield* firedEvents;

        expect(runCircleAgentCheckBackTurn).toHaveBeenCalledWith({ checkBackId: CHECK_BACK_ID });
        expect(row.status).toBe("done");
        expect(row.firedAt).toBeInstanceOf(Date);
        expect(fired).toMatchObject([{ properties: { nudged: true } }]);
      }).pipe(Effect.provide(MockedTurnLive)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves the check back pending while its turn waits for a busy thread",
    () =>
      Effect.gen(function* () {
        vi.mocked(runCircleAgentCheckBackTurn).mockImplementation(
          () => Effect.succeed("waiting") as never,
        );

        yield* seedCheckBack("pending", true);
        yield* runCircleAgentCheckBack({ checkBackId: CHECK_BACK_ID });

        const row = yield* checkBackStatus;

        expect(row.status).toBe("pending");
        expect(row.firedAt).toBeNull();
        expect(yield* firedEvents).toEqual([]);
      }).pipe(Effect.provide(MockedTurnLive)),
    TEST_TIMEOUT,
  );

  it.effect(
    "cancels a check back whose promise reply is gone",
    () =>
      Effect.gen(function* () {
        yield* seedCheckBack("pending", false);
        yield* runCircleAgentCheckBack({ checkBackId: CHECK_BACK_ID });

        expect(runCircleAgentCheckBackTurn).not.toHaveBeenCalled();
        expect((yield* checkBackStatus).status).toBe("cancelled");
        expect(yield* firedEvents).toEqual([]);
      }).pipe(Effect.provide(MockedTurnLive)),
    TEST_TIMEOUT,
  );

  it.effect(
    "skips a check back that is no longer pending",
    () =>
      Effect.gen(function* () {
        yield* seedCheckBack("cancelled", true);
        yield* runCircleAgentCheckBack({ checkBackId: CHECK_BACK_ID });
        yield* runCircleAgentCheckBack({ checkBackId: "check-back-missing" });

        expect(runCircleAgentCheckBackTurn).not.toHaveBeenCalled();
        expect((yield* checkBackStatus).status).toBe("cancelled");
      }).pipe(Effect.provide(MockedTurnLive)),
    TEST_TIMEOUT,
  );
});
