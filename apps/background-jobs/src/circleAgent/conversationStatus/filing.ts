import type { AgentWriteMember } from "#circleAgent/writeTypes";
import type { FiledPlacementOptions, FiledRequest, FileStatusRequestOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { moveRequest } from "./move.ts";

const filingRequest = ({ turn, actions }: FiledPlacementOptions) =>
  Option.all({
    messageId: Option.fromNullable(turn.sourceReplyId),
    toPostId: Array.findFirst(actions, (action) =>
      Option.filter(
        action.targetRef,
        (ref) => action.kind === "status" && action.status === "succeeded" && ref !== turn.postId,
      ),
    ),
  });

export const requestHasThreadReplies = Effect.fn("circleAgent.conversationStatus.threadReplies")(
  function* (messageId: string) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment.findFirst({
      where: { ...PUBLISHED_COMMENT, repliesToId: messageId },
      select: { id: true },
    });

    return reply !== null;
  },
);

export const filedPlacement = Effect.fn("circleAgent.conversationStatus.filedPlacement")(function* (
  options: FiledPlacementOptions,
) {
  const db = yield* PrismaService;

  const filed = yield* Effect.transposeMapOption(
    filingRequest(options),
    ({ messageId, toPostId }) =>
      db.teamMessageBoardPostComment
        .findFirst({ where: { id: messageId, postId: toPostId }, select: { id: true } })
        .pipe(
          Effect.map((message) =>
            Option.map(
              Option.fromNullable(message),
              (): FiledRequest => ({ postId: toPostId, threadRootId: messageId }),
            ),
          ),
        ),
  );

  return Option.flatten(filed);
});

interface PlaceRequestOptions {
  readonly messageId: string;
  readonly toPostId: string;
  readonly circleId: string;
  readonly member: AgentWriteMember;
  readonly agentReplyId: string;
}

const placeRequest = Effect.fn("circleAgent.conversationStatus.placeRequest")(function* ({
  agentReplyId,
  ...move
}: PlaceRequestOptions) {
  const db = yield* PrismaService;

  const [replied, answered] = yield* Effect.all(
    [
      requestHasThreadReplies(move.messageId),
      db.teamMessageBoardPostComment
        .findUnique({ where: { id: agentReplyId }, select: { id: true } })
        .pipe(Effect.map((reply) => reply !== null)),
    ],
    { concurrency: "unbounded" },
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.request_has_thread_replies": replied,
    "circle_agent.reply_already_posted": answered,
  });

  if (replied || answered) return false;

  return yield* moveRequest(move);
});

interface RepointCheckBacksOptions {
  readonly promiseReplyId: string;
  readonly filed: FiledRequest;
}

const repointCheckBacks = Effect.fn("circleAgent.conversationStatus.repointCheckBacks")(function* ({
  promiseReplyId,
  filed,
}: RepointCheckBacksOptions) {
  const db = yield* PrismaService;

  const { count } = yield* db.circleAgentCheckBack.updateMany({
    where: { promiseReplyId, status: "pending" },
    data: { postId: filed.postId, threadRootId: filed.threadRootId },
  });

  yield* Effect.annotateCurrentSpan({ "circle_agent.check_backs_repointed": count });
});

export const fileStatusRequest = Effect.fn("circleAgent.conversationStatus.fileRequest")(
  function* ({ turn, member, circleId, actions }: FileStatusRequestOptions) {
    const db = yield* PrismaService;

    const request = filingRequest({ turn, actions });

    if (Option.isNone(request)) return Option.none<FiledRequest>();

    const { messageId, toPostId } = request.value;
    const message = yield* db.teamMessageBoardPostComment.findFirst({
      where: { id: messageId, OR: [{ teamId: circleId }, { post: { teamId: circleId } }] },
      select: { postId: true },
    });
    const filed = { postId: toPostId, threadRootId: messageId };

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turn.id,
      "circle_agent.filing_target": toPostId,
      "circle_agent.request_found": message !== null,
    });

    if (message === null) return Option.none<FiledRequest>();

    const placed = yield* Effect.if(message.postId === toPostId, {
      onTrue: () => Effect.succeed(true),
      onFalse: () =>
        placeRequest({
          messageId,
          toPostId,
          circleId,
          member,
          agentReplyId: turn.agentReplyId,
        }),
    });

    if (!placed) return Option.none<FiledRequest>();

    yield* repointCheckBacks({ promiseReplyId: turn.agentReplyId, filed });

    return Option.some<FiledRequest>(filed);
  },
);
