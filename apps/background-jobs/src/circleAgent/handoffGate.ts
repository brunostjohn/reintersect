import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { findAgentBlocks } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Order, pipe } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CircleAgentHandoff } from "./contextTypes";
import { isLongReply } from "./longReply";

export const HANDOFF_MAX_REPLIES_BETWEEN = 3;

interface HandoffThreadReply {
  readonly id: string;
  readonly createdAt: Date;
}

interface HandoffAgentReply extends HandoffThreadReply {
  readonly content: JSONContent;
}

interface HandoffFromThreadOptions {
  readonly replies: ReadonlyArray<HandoffThreadReply>;
  readonly agentReplies: ReadonlyArray<HandoffAgentReply>;
  readonly requestReplyId: string | null;
  readonly liveChatIds: ReadonlyArray<string>;
}

const byTime = Order.combine(
  Order.mapInput(Order.Date, (reply: HandoffThreadReply) => reply.createdAt),
  Order.mapInput(Order.string, (reply: HandoffThreadReply) => reply.id),
);

export const threadChatIds = (agentReplies: ReadonlyArray<HandoffAgentReply>) =>
  pipe(
    Array.sort(agentReplies, byTime),
    Array.flatMap(({ content }) => findAgentBlocks(content)),
    Array.filterMap((block) => Option.liftPredicate(block.id, () => block.kind === "chat")),
    Array.dedupe,
  );

const isClose = (from: number, to: number) => to - from - 1 <= HANDOFF_MAX_REPLIES_BETWEEN;

export const handoffFromThread = ({
  replies,
  agentReplies,
  requestReplyId,
  liveChatIds,
}: HandoffFromThreadOptions) =>
  Option.match(
    Array.findFirst(threadChatIds(agentReplies), (chatId) => Array.contains(liveChatIds, chatId)),
    {
      onSome: (chatId) => CircleAgentHandoff.Moved({ chatId }),
      onNone: () => {
        const ids = Array.map(Array.sort(replies, byTime), ({ id }) => id);
        const position = (replyId: string) => Array.findFirstIndex(ids, (id) => id === replyId);
        const requestAt = pipe(
          Option.fromNullable(requestReplyId),
          Option.flatMap(position),
          Option.getOrElse(() => ids.length),
        );
        const longAt = pipe(
          agentReplies,
          Array.filter(({ content }) => isLongReply(agentDocToMarkdown(content))),
          Array.filterMap(({ id }) => position(id)),
          Array.filter((index) => index < requestAt),
          Array.sort(Order.number),
          Array.takeRight(2),
        );
        const [older, newer] = longAt;

        if (older === undefined || newer === undefined) return CircleAgentHandoff.None();

        return isClose(older, newer) && isClose(newer, requestAt)
          ? CircleAgentHandoff.Ready()
          : CircleAgentHandoff.None();
      },
    },
  );

interface LoadCircleAgentHandoffOptions {
  readonly postId: string;
  readonly threadRootId: string;
  readonly requestReplyId: string | null;
}

export const loadCircleAgentHandoff = Effect.fn("circleAgent.loadHandoff")(function* ({
  postId,
  threadRootId,
  requestReplyId,
}: LoadCircleAgentHandoffOptions) {
  const db = yield* PrismaService;

  const inThread = {
    ...PUBLISHED_COMMENT,
    postId,
    OR: [{ id: threadRootId }, { repliesToId: threadRootId }],
  };
  const [replies, agentReplies] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: inThread,
        select: { id: true, createdAt: true },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { ...inThread, authorId: CIRCLE_AGENT_ACTOR_ID },
        select: { id: true, createdAt: true, content: true },
      }),
    ],
    { concurrency: "unbounded" },
  );
  const agentContents = Array.map(agentReplies, (reply) => ({
    ...reply,
    content: reply.content as JSONContent,
  }));
  const chatIds = threadChatIds(agentContents);
  const liveChats = yield* Effect.if(Array.isNonEmptyReadonlyArray(chatIds), {
    onTrue: () =>
      db.memberAgentConversation.findMany({
        where: { id: { in: chatIds }, deletedAt: null },
        select: { id: true },
      }),
    onFalse: () => Effect.succeed(Array.empty<{ readonly id: string }>()),
  });
  const handoff = handoffFromThread({
    replies,
    agentReplies: agentContents,
    requestReplyId,
    liveChatIds: Array.map(liveChats, ({ id }) => id),
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.handoff": handoff._tag,
    "circle_agent.thread_agent_replies": agentReplies.length,
  });

  return handoff;
});
