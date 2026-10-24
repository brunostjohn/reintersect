import type { ActorKind } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type {
  ChatAgentTurnOptions,
  ChatAgentTurnReason,
  ChatEditAssistanceOptions,
} from "#circleChat/types";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { chatMentionTyping, holdAgentTyping } from "@reintersect/effect/services/agentTyping";
import { defer } from "@reintersect/effect/utils";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { builder } from "@reintersect/zero";
import { Effect, Option, pipe } from "effect";
import { replySharedAcrossConnection } from "#circleAgent/connection";
import { circleAgentEnabled } from "#circleAgent/flag";
import { scheduleQuestionHint, scheduleReplyAssistance } from "#circleAgent/schedule";
import { addsReintersectMention, circleAgentTrigger } from "#circleAgent/trigger";

const AGENT_MENTION_RETRY = {
  attempts: 8,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

interface ReachedAgentTurnOptions extends ChatAgentTurnOptions {
  readonly sharedAcrossConnection: boolean;
}

interface FiledAgentTurnOptions extends ReachedAgentTurnOptions {
  readonly postId: string;
  readonly inlineReplyAuthorKind: Option.Option<ActorKind>;
}

interface UnfiledAssistanceOptions extends ReachedAgentTurnOptions {
  readonly reason: Option.Option<ChatAgentTurnReason>;
}

const showAgentTyping = ({
  ctx,
  teamId,
  messageId,
}: Pick<ChatAgentTurnOptions, "ctx" | "teamId" | "messageId">) =>
  holdAgentTyping(chatMentionTyping({ orgId: ctx.orgId, teamId, messageId }));

const scheduleFiledReplyAssistance = Effect.fn("circleChat.agentTurn.filed")(function* ({
  ctx,
  teamId,
  messageId,
  content,
  createdAt,
  postId,
  inlineReplyAuthorKind,
  sharedAcrossConnection,
}: FiledAgentTurnOptions) {
  const plainText = yield* convertToPlainText("comments", content);

  const turnScheduled = yield* scheduleReplyAssistance({
    trigger: circleAgentTrigger({
      kind: "reply",
      id: messageId,
      authorKind: "member",
      content,
      threadRoot: Option.none(),
      inlineReplyAuthorKind,
      sharedAcrossConnection,
    }),
    member: ctx,
    postId,
    replyId: messageId,
    plainText,
    updatedAt: createdAt,
  });

  yield* showAgentTyping({ ctx, teamId, messageId }).pipe(Effect.when(() => turnScheduled));
});

const scheduleUnfiledAssistance = Effect.fn("circleChat.agentTurn.unfiled")(function* ({
  ctx,
  teamId,
  messageId,
  content,
  createdAt,
  reason,
  sharedAcrossConnection,
}: UnfiledAssistanceOptions) {
  const schedule = yield* BackgroundJobs;

  const addressed = Option.filter(reason, () => !sharedAcrossConnection);
  const enabled = yield* Effect.if(Option.isSome(addressed), {
    onTrue: () => circleAgentEnabled({ orgId: ctx.orgId, userId: ctx.userId }),
    onFalse: () => Effect.succeed(false),
  });
  const plainText = yield* convertToPlainText("comments", content);

  yield* Option.match(
    Option.filter(addressed, () => enabled),
    {
      onNone: () => scheduleQuestionHint({ replyId: messageId, plainText, updatedAt: createdAt }),
      onSome: (wake) =>
        schedule("circle-chat-agent-mention", {
          payload: { teamId, messageId, triggeredByMemberId: ctx.memberId, reason: wake },
          idempotencyKey: messageId,
          ...AGENT_MENTION_RETRY,
        }).pipe(
          Effect.zipRight(showAgentTyping({ ctx, teamId, messageId })),
          Effect.catchTags({
            AddJobError: (error) =>
              Effect.logError("Failed to schedule the chat agent mention", {
                cause: error,
                messageId,
              }),
            GetQueueError: (error) =>
              Effect.logError("Failed to schedule the chat agent mention", {
                cause: error,
                messageId,
              }),
          }),
        ),
    },
  );
});

const findInlineReplyAuthorKind = Effect.fn("circleChat.agentTurn.inlineReplyAuthor")(function* ({
  teamId,
  replyToMessageId,
}: Pick<ChatAgentTurnOptions, "teamId" | "replyToMessageId">) {
  const tx = yield* TransactionService;

  const target = yield* Effect.transposeMapOption(
    Option.fromNullable(replyToMessageId),
    (targetId) =>
      tx.run(
        builder.teamMessageBoardPostComment
          .where("id", "=", targetId)
          .where("teamId", "=", teamId)
          .related("author")
          .one(),
      ),
  );

  return pipe(
    target,
    Option.flatMap(Option.fromNullable),
    Option.flatMap(({ author }) => Option.fromNullable(author)),
    Option.map(({ kind }) => kind),
  );
});

const agentTurnReason = (content: JSONContent, inlineReplyAuthorKind: Option.Option<ActorKind>) => {
  if (Option.contains(inlineReplyAuthorKind, "agent")) {
    return Option.some<ChatAgentTurnReason>("inlineReply");
  }

  return Option.liftPredicate<ChatAgentTurnReason>("mention", () => mentionsReintersect(content));
};

const chatMessageSharedAcrossConnection = Effect.fn("circleChat.agentTurn.connectionReach")(
  function* ({ teamId, messageId }: Pick<ChatAgentTurnOptions, "teamId" | "messageId">) {
    const tx = yield* TransactionService;

    const message = yield* tx
      .run(builder.teamMessageBoardPostComment.where("id", "=", messageId).one())
      .pipe(Effect.andThen(Option.fromNullable));

    return yield* replySharedAcrossConnection({
      teamId,
      internal: message.internal,
      rootAuthorKind: Option.none(),
      parentAuthorKind: Option.none(),
    });
  },
);

export const scheduleChatAgentTurn = Effect.fn("circleChat.scheduleAgentTurn")(function* (
  options: ChatAgentTurnOptions,
) {
  const inlineReplyAuthorKind = yield* findInlineReplyAuthorKind(options);
  const reason = agentTurnReason(options.content, inlineReplyAuthorKind);
  const sharedAcrossConnection = yield* Effect.if(Option.isSome(reason), {
    onTrue: () => chatMessageSharedAcrossConnection(options),
    onFalse: () => Effect.succeed(false),
  });
  const reached = { ...options, sharedAcrossConnection };

  yield* defer(
    Option.match(Option.fromNullable(options.postId), {
      onNone: () => scheduleUnfiledAssistance({ ...reached, reason }),
      onSome: (postId) =>
        scheduleFiledReplyAssistance({ ...reached, postId, inlineReplyAuthorKind }),
    }),
  );
});

export const scheduleChatEditAssistance = Effect.fn("circleChat.scheduleEditAssistance")(
  function* ({ previousContent, editedAt, ...message }: ChatEditAssistanceOptions) {
    yield* Effect.if(addsReintersectMention(previousContent, message.content), {
      onTrue: () => scheduleChatAgentTurn({ ...message, createdAt: editedAt }),
      onFalse: () =>
        convertToPlainText("comments", message.content).pipe(
          Effect.flatMap((plainText) =>
            defer(
              scheduleQuestionHint({ replyId: message.messageId, plainText, updatedAt: editedAt }),
            ),
          ),
        ),
    });
  },
);
