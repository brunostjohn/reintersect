import type { RunReportPlacement } from "./types";
import { EXECUTE_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { ExecuteSystemEventDataSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

interface ReplyAnchorOptions {
  readonly postId: string;
  readonly replyId: string;
}

const replyAnchor = Effect.fn("circleAgent.runReport.replyAnchor")(function* ({
  postId,
  replyId,
}: ReplyAnchorOptions) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findFirst({
    where: { ...PUBLISHED_COMMENT, id: replyId, postId },
    select: { id: true, repliesToId: true },
  });

  return Option.fromNullable(reply);
});

const focusReplyId = Effect.fn("circleAgent.runReport.focusReply")(function* (runId: string) {
  const db = yield* PrismaService;

  const event = yield* db.memberAgentConversationSystemEvent.findFirst({
    where: { conversationId: runId, kind: EXECUTE_SYSTEM_EVENT_KIND },
    orderBy: { createdAt: "asc" },
    select: { data: true },
  });

  return Option.flatMap(
    Option.flatMap(Option.fromNullable(event), ({ data }) =>
      Schema.decodeUnknownOption(ExecuteSystemEventDataSchema)(data),
    ),
    ({ focusReplyId: replyId }) => Option.fromNullable(replyId),
  );
});

export interface ResolveRunReportPlacementOptions {
  readonly runId: string;
  readonly postId: string;
}

export const resolveRunReportPlacement = Effect.fn("circleAgent.runReport.placement")(function* ({
  runId,
  postId,
}: ResolveRunReportPlacementOptions) {
  const db = yield* PrismaService;

  const agentTurn = yield* db.circleAgentTurn.findFirst({
    where: { runConversationId: runId, postId },
    select: { agentReplyId: true, threadRootId: true },
  });
  const runMessage = yield* Effect.transposeMapOption(
    Option.fromNullable(agentTurn),
    ({ agentReplyId, threadRootId }) =>
      replyAnchor({ postId, replyId: agentReplyId }).pipe(
        Effect.map(
          Option.map(
            ({ id }): RunReportPlacement => ({
              postId,
              sourceReplyId: id,
              threadRootId: threadRootId ?? id,
            }),
          ),
        ),
      ),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(runMessage)) return runMessage.value;

  const focus = yield* focusReplyId(runId);
  const focused = yield* Effect.transposeMapOption(focus, (replyId) =>
    replyAnchor({ postId, replyId }),
  ).pipe(Effect.map(Option.flatten));

  return Option.match(focused, {
    onNone: (): RunReportPlacement => ({ postId, sourceReplyId: null, threadRootId: null }),
    onSome: ({ id, repliesToId }): RunReportPlacement => ({
      postId,
      sourceReplyId: id,
      threadRootId: repliesToId ?? id,
    }),
  });
});
