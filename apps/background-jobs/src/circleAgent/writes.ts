import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import { getMentionedPersonIds, hasNode } from "@reintersect/tiptap/isomorphic";
import { circleAgentMutators } from "@reintersect/zero/mutations";
import { failUnscheduledDecisionRun, ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { attachReplyIntegrationBlocks } from "#circleAgent/integrationBlocks";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import {
  AgentDecisionRunMissingError,
  AgentWriteAccessLostError,
  type AgentWriteTurn,
  type PostAgentReplyOptions,
  type StartCircleDecisionOptions,
} from "#circleAgent/writeTypes";
import { MAX_MENTION_RECIPIENTS } from "#exports/mentionNotifications";

const reportsOnRun = (turn: AgentWriteTurn) => turn.trigger === "runReport";

const agentReplyPlacement = Effect.fn("circleAgent.replyPlacement")(function* (
  turn: AgentWriteTurn,
) {
  const db = yield* PrismaService;

  const chatTrigger = yield* Effect.transposeMapOption(
    Option.fromNullable(turn.sourceReplyId),
    (id) =>
      db.teamMessageBoardPostComment.findFirst({
        where: {
          id,
          repliesToId: null,
          author: { kind: { in: reportsOnRun(turn) ? ["member", "agent"] : ["member"] } },
          streamEntry: { isNot: null },
        },
        select: { id: true },
      }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  return Option.match(chatTrigger, {
    onNone: () => ({ repliesToId: turn.threadRootId, replyToMessageId: undefined }),
    onSome: ({ id }) => ({ repliesToId: null, replyToMessageId: id }),
  });
});

export const postAgentReply = Effect.fn("circleAgent.postAgentReply")(function* ({
  turn,
  member,
  content,
  excludedMentionIds = [],
}: PostAgentReplyOptions) {
  const zero = yield* ServerZero;
  const scheduling = yield* CircleAgentScheduling;

  yield* ensureAgentActor;

  const lost = new AgentWriteAccessLostError({ postId: turn.postId, memberId: member.memberId });
  const createdAt = yield* Clock.currentTimeMillis;
  const { repliesToId, replyToMessageId } = yield* agentReplyPlacement(turn);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": turn.postId,
    "circle_agent.reply_id": turn.agentReplyId,
    "circle_agent.inline_reply": replyToMessageId !== undefined,
  });
  yield* zero
    .runMutator(circleAgentMutators.postReply, {
      args: {
        id: turn.agentReplyId,
        postId: turn.postId,
        repliesToId,
        replyToMessageId,
        content,
        createdAt,
        eventId: createUlid(createdAt),
        unattributed: reportsOnRun(turn),
      },
      ctx: member,
    })
    .pipe(
      Effect.catchTags({
        NoSuchElementException: () => lost,
        ConnectCircleReadOnlyError: () => lost,
      }),
    );

  yield* attachReplyIntegrationBlocks({ content, turn, member });
  yield* scheduling.scheduleReplyFollowUps({
    commentId: turn.agentReplyId,
    repliesToId,
    mentionedMemberIds: pipe(
      getMentionedPersonIds(content),
      Array.difference(excludedMentionIds),
      Array.take(MAX_MENTION_RECIPIENTS),
    ),
  });
  yield* scheduling
    .scheduleBindPostResources({ postId: turn.postId })
    .pipe(Effect.when(() => hasNode(content, "referenceBlock")));
});

const reusedDecisionRunId = Effect.fn("circleAgent.reusedDecisionRunId")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { latestDecisionRunId: true },
  });

  return yield* Option.fromNullable(post?.latestDecisionRunId).pipe(
    Option.match({
      onNone: () => Effect.fail(new AgentDecisionRunMissingError({ postId })),
      onSome: Effect.succeed,
    }),
  );
});

export const startCircleDecision = Effect.fn("circleAgent.startCircleDecision")(function* ({
  turn,
  member,
}: StartCircleDecisionOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const scheduling = yield* CircleAgentScheduling;
  const analytics = yield* AnalyticsService;

  const { postId, decisionRunId } = turn;
  const lost = new AgentWriteAccessLostError({ postId, memberId: member.memberId });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": postId,
    "circle_agent.decision_run_id": decisionRunId,
  });
  yield* zero
    .runMutator(circleAgentMutators.startDecision, {
      args: { postId, decisionRunId, resultDecisionId: turn.resultDecisionId },
      ctx: member,
    })
    .pipe(
      Effect.catchTags({
        DecisionPostNotFoundError: () => lost,
        ConnectCircleReadOnlyError: () => lost,
      }),
    );

  const ownRun = yield* db.teamMessageBoardPostDecisionRun
    .findUnique({ where: { id: decisionRunId }, select: { post: { select: { teamId: true } } } })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.annotateCurrentSpan({ "circle_agent.decision_run_reused": Option.isNone(ownRun) });

  if (Option.isNone(ownRun)) return yield* reusedDecisionRunId(postId);

  const session = analytics.forSubject({ circleId: ownRun.value.post.teamId, ...member });

  yield* session.capture("decision_requested", {
    post_id: postId,
    decision_run_id: decisionRunId,
    origin: "circle_agent",
    $insert_id: `decision-requested-${decisionRunId}`,
  });
  yield* scheduling.scheduleDecisionGathering({ decisionRunId }).pipe(
    Effect.tapError(() => failUnscheduledDecisionRun(decisionRunId)),
    Effect.andThen(() =>
      session.capture("decision_created", {
        post_id: postId,
        decision_run_id: decisionRunId,
        has_resolution_note: false,
        has_anchor_reply: false,
        $insert_id: `decision-created-${decisionRunId}`,
      }),
    ),
    Effect.catchTags({
      AddJobError: (error) =>
        Effect.logError("Failed to schedule decision gathering", { cause: error, decisionRunId }),
      GetQueueError: (error) =>
        Effect.logError("Failed to schedule decision gathering", { cause: error, decisionRunId }),
    }),
  );

  return decisionRunId;
});
