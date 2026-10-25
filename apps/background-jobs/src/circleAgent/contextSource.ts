import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContextTurn, CircleAgentThread } from "./contextTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { MESSAGE_ATTACHMENTS_SELECT, withMessageAttachments } from "#ai/messageAttachments";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { checkBackIdFromSourceKey } from "./checkBackTypes";
import { circleAgentModeTraits } from "./modes";

const followsPromise = (turn: CircleAgentContextTurn) =>
  circleAgentModeTraits(turn.trigger).source === "checkBackPromise";

const loadCheckBackPromise = Effect.fn("circleAgent.loadCheckBackPromise")(function* (
  turn: CircleAgentContextTurn,
) {
  const db = yield* PrismaService;

  const checkBackId = Option.filter(checkBackIdFromSourceKey(turn.sourceKey), () =>
    followsPromise(turn),
  );

  return yield* Effect.transposeMapOption(checkBackId, (id) =>
    db.circleAgentCheckBack
      .findFirst({
        where: { id, postId: turn.postId },
        select: {
          id: true,
          about: true,
          createdAt: true,
          dueAt: true,
          promiseReplyId: true,
          threadRootId: true,
        },
      })
      .pipe(Effect.map(Option.fromNullable)),
  ).pipe(Effect.map(Option.flatten));
});

interface LoadCircleAgentSourceOptions {
  readonly turn: CircleAgentContextTurn;
  readonly postContent: unknown;
}

export const loadCircleAgentSource = Effect.fn("circleAgent.loadSource")(function* ({
  turn,
  postContent,
}: LoadCircleAgentSourceOptions) {
  const db = yield* PrismaService;

  const checkBack = yield* loadCheckBackPromise(turn);
  const threadRootId = Option.match(checkBack, {
    onNone: () => turn.threadRootId,
    onSome: (promise) => promise.threadRootId,
  });
  const sourceReplyId = Option.orElse(
    Option.map(checkBack, ({ promiseReplyId }) => promiseReplyId),
    () => Option.fromNullable(turn.sourceReplyId),
  );
  const replyContent = yield* Effect.transposeMapOption(sourceReplyId, (replyId) =>
    db.teamMessageBoardPostComment
      .findFirst({
        where: { ...PUBLISHED_COMMENT, id: replyId, postId: turn.postId },
        select: { content: true, attachments: MESSAGE_ATTACHMENTS_SELECT },
      })
      .pipe(
        Effect.map((row) =>
          Option.map(Option.fromNullable(row), ({ content, attachments }) =>
            withMessageAttachments({ content: content as JSONContent, attachments }),
          ),
        ),
      ),
  );
  const postAttachments = yield* Effect.if(Option.isNone(sourceReplyId), {
    onTrue: () =>
      db.fileUpload.findMany({
        where: {
          ...MESSAGE_ATTACHMENTS_SELECT.where,
          uploadLocation: "Post",
          locationId: turn.postId,
        },
        select: MESSAGE_ATTACHMENTS_SELECT.select,
      }),
    onFalse: () => Effect.succeed([]),
  });
  const missing =
    (followsPromise(turn) && Option.isNone(checkBack)) ||
    Option.exists(replyContent, Option.isNone);
  const document = Option.match(Option.flatten(replyContent), {
    onNone: () => ({
      type: "posts" as const,
      content: withMessageAttachments({
        content: postContent as JSONContent,
        attachments: postAttachments,
      }),
    }),
    onSome: (content) => ({ type: "comments" as const, content: content as JSONContent }),
  });

  return Option.liftPredicate({ checkBack, threadRootId, sourceReplyId, document }, () => !missing);
});

export const threadMaterial = (thread: Option.Option<CircleAgentThread>) =>
  Option.match(thread, {
    onNone: () => ({ texts: Array.empty<string>(), reactions: Array.empty<string>() }),
    onSome: ({ replies }) => ({
      texts: Array.map(replies, ({ text }) => text),
      reactions: Array.flatMap(replies, ({ reactions }) =>
        Array.filterMap(reactions, ({ emoji, fromPeople }) =>
          Option.liftPredicate(emoji, () => fromPeople),
        ),
      ),
    }),
  });
