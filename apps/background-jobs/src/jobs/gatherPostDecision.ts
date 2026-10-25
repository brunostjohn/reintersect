import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { decisionGatherVersion, decisionUnderFirewall } from "#decisions/firewall";
import { gatherDecisionConversation } from "#decisions/gather";
import { DECISION_REACTION_QUERY } from "#decisions/gatherReactions";
import {
  advanceCurrentDecisionRun,
  failDecisionRun,
  isCurrentDecisionCheckpoint,
  loadActiveDecisionRun,
} from "#decisions/runState";
import { GatherPostDecisionDefinition } from "#jobDefinitions/gatherPostDecision";
import { implementJob } from "#lib/jobs/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { DecisionPipelineScheduler } from "#services/decisionPipeline";

interface DecisionGatheringRun {
  id: string;
  postId: string;
  post: { teamId: string };
  createdAt: Date;
  requestedByMemberId: string;
  resultDecisionId: string | null;
  resolutionNote: JSONContent | null;
  privateData: {
    anchorReplyId: string | null;
    conversation: unknown;
    gatherVersion: string | null;
  };
}

const loadOrGatherConversation = Effect.fn("decision.loadOrGatherConversation")(function* (
  run: DecisionGatheringRun,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "decision.post_id": run.postId,
    "decision.run_id": run.id,
  });

  const shared = yield* decisionUnderFirewall({ postId: run.postId, teamId: run.post.teamId });
  const gatherVersion = decisionGatherVersion(shared);

  yield* Effect.annotateCurrentSpan({ "decision.connected_circle": shared });

  if (
    isCurrentDecisionCheckpoint({
      checkpoint: run.privateData.conversation,
      currentVersion: gatherVersion,
      storedVersion: run.privateData.gatherVersion,
    })
  ) {
    yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": true });

    return yield* advanceCurrentDecisionRun(run.id, {
      status: "extracting",
    });
  }

  yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": false });

  const started = yield* advanceCurrentDecisionRun(run.id, {
    status: "gathering",
    failureReason: null,
    completedAt: null,
  });

  if (!started) return false;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: run.postId },
    include: {
      author: { select: ACTOR_IDENTITY_SELECT },
      team: true,
      reactions: DECISION_REACTION_QUERY,
    },
  });
  const comments = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId: run.postId,
      author: { kind: { not: "agent" } },
      ...(shared ? CONNECT_SHARED_REPLY_WHERE : {}),
    },
    include: { author: { select: ACTOR_IDENTITY_SELECT }, reactions: DECISION_REACTION_QUERY },
    orderBy: { createdAt: "asc" },
  });
  const anchorReplyId = Option.fromNullable(run.privateData.anchorReplyId).pipe(
    Option.filter((anchorId) => comments.some((comment) => comment.id === anchorId)),
  );
  const resolutionNote = Option.all({
    document: Option.fromNullable(run.resolutionNote),
    messageId: Option.fromNullable(run.resultDecisionId),
  }).pipe(
    Option.map(({ document, messageId }) => ({
      messageId,
      createdAt: run.createdAt.toISOString(),
      document,
    })),
  );
  const now = yield* Clock.currentTimeMillis;
  const conversation = yield* gatherDecisionConversation({
    post,
    comments,
    anchorReplyId,
    resolutionNote,
    requestedByMemberId: run.requestedByMemberId,
    referenceTime: new Date(now).toISOString(),
    timezone: "UTC",
    connectedCircle: shared,
  }).pipe(
    Effect.annotateSpans({
      "decision.post_id": run.postId,
      "decision.run_id": run.id,
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "decision.conversation.member_count": conversation.members.length,
    "decision.conversation.message_count": conversation.messages.length,
  });

  yield* db.teamMessageBoardPostDecisionRunPrivate.update({
    where: { runId: run.id },
    data: {
      conversation,
      gatherVersion,
      extraction: null,
      extractionModel: null,
      extractionPromptVersion: null,
      composition: null,
      compositionModel: null,
      compositionPromptVersion: null,
      failureCode: null,
    },
  });

  return yield* advanceCurrentDecisionRun(run.id, {
    status: "extracting",
    failureReason: null,
    completedAt: null,
  });
});

export const GatherPostDecision = implementJob(GatherPostDecisionDefinition, {
  run: Effect.fn("GatherPostDecisionJob.run")(function* ({ decisionRunId, anchorReplyId }) {
    const scheduler = yield* DecisionPipelineScheduler;

    yield* Effect.annotateCurrentSpan({
      "decision.run_id": decisionRunId,
      "decision.stage": "gather",
    });

    const runOption = yield* loadActiveDecisionRun({
      decisionRunId,
      initializePrivateData: { anchorReplyId },
    });

    if (Option.isNone(runOption)) return;

    const run = runOption.value;
    yield* Effect.annotateCurrentSpan({ "decision.post_id": run.postId });

    const gathered = yield* loadOrGatherConversation(run).pipe(
      Effect.catchTag("DecisionConversationTooLargeError", () =>
        failDecisionRun({
          decisionRunId,
          failureCode: "conversation-too-large",
          failureReason: "This conversation is too long to turn into a reliable decision yet.",
        }).pipe(Effect.as(false)),
      ),
    );

    if (!gathered) return;

    yield* scheduler.scheduleExtraction(run.id);
  }),
  onFinalFailure: ({ decisionRunId }: { decisionRunId: string }) =>
    failDecisionRun({
      decisionRunId,
      failureCode: "gathering-failed",
      failureReason: "We couldn't read the full conversation. Try again in a moment.",
    }),
});
