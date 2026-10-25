import type { CircleAgentCheckBackStatus } from "@reintersect/database/generatedClient";
import type { CircleAgentCheckBackPayload } from "./checkBackTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { runCircleAgentCheckBackTurn } from "./turn";

interface SettleCheckBackOptions {
  readonly checkBackId: string;
  readonly status: Exclude<CircleAgentCheckBackStatus, "pending">;
}

const settleCheckBack = Effect.fn("circleAgent.checkBack.settle")(function* ({
  checkBackId,
  status,
}: SettleCheckBackOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const { count } = yield* db.circleAgentCheckBack.updateMany({
    where: { id: checkBackId, status: "pending" },
    data: { status, firedAt: new Date(now) },
  });

  return count === 1;
});

const loadPendingCheckBack = Effect.fn("circleAgent.checkBack.load")(function* (
  checkBackId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.circleAgentCheckBack.findUnique({
    where: { id: checkBackId },
    select: {
      status: true,
      postId: true,
      promiseReplyId: true,
      organizationId: true,
      post: { select: { teamId: true } },
      requestedByMember: { select: { id: true, userId: true } },
    },
  });

  return Option.filter(Option.fromNullable(row), ({ status }) => status === "pending");
});

interface PromiseReplyOptions {
  readonly postId: string;
  readonly promiseReplyId: string;
}

const promiseReplyExists = Effect.fn("circleAgent.checkBack.promiseExists")(function* ({
  postId,
  promiseReplyId,
}: PromiseReplyOptions) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: promiseReplyId, postId, ...PUBLISHED_COMMENT },
    select: { id: true },
  });

  return reply !== null;
});

const turnNudged = Effect.fn("circleAgent.checkBack.nudged")(function* (checkBackId: string) {
  const db = yield* PrismaService;

  const turn = yield* db.circleAgentTurn.findUnique({
    where: { sourceKey: circleAgentCheckBackSourceKey(checkBackId) },
    select: { outcome: true },
  });

  return turn?.outcome === "answer";
});

export const runCircleAgentCheckBack = Effect.fn("circleAgent.checkBack")(function* ({
  checkBackId,
}: CircleAgentCheckBackPayload) {
  const analytics = yield* AnalyticsService;

  const pending = yield* loadPendingCheckBack(checkBackId);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.check_back_id": checkBackId,
    "circle_agent.check_back_pending": Option.isSome(pending),
  });

  if (Option.isNone(pending)) return;

  const checkBack = pending.value;
  const promised = yield* promiseReplyExists(checkBack);

  yield* Effect.annotateCurrentSpan({ "circle_agent.check_back_promise_found": promised });

  if (!promised) {
    yield* settleCheckBack({ checkBackId, status: "cancelled" });

    return;
  }

  const progress = yield* runCircleAgentCheckBackTurn({ checkBackId });

  yield* Effect.annotateCurrentSpan({ "circle_agent.check_back_turn_progress": progress });

  if (progress === "waiting") return;

  const settled = yield* settleCheckBack({ checkBackId, status: "done" });
  const nudged = yield* turnNudged(checkBackId);
  const session = analytics.forSubject({
    circleId: checkBack.post.teamId,
    memberId: checkBack.requestedByMember.id,
    orgId: checkBack.organizationId,
    userId: checkBack.requestedByMember.userId,
  });

  yield* Effect.annotateCurrentSpan({ "circle_agent.check_back_nudged": nudged });
  yield* session
    .capture("circle_agent_check_back_fired", {
      nudged,
      $insert_id: `circle-agent-check-back-fired-${checkBackId}`,
    })
    .pipe(Effect.when(() => settled));
});
