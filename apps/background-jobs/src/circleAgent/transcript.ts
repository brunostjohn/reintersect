import type { AgentMessage } from "#ai/agentMessages/index";
import type { TurnUser } from "#ai/agentTurnContext";
import type { Audience } from "#ai/tools/audience";
import type { CircleAgentThreadReply, LoadedCircleAgentThread } from "./contextTypes";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_REPLY_SELECT,
  loadAgentMessages,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { actorLabel } from "#ai/execute/text";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { messageImageIds } from "./turnImages";

export const CIRCLE_AGENT_THREAD_REPLY_LIMIT = AGENT_MESSAGE_BUDGETS.thread.count;

export const CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS = AGENT_MESSAGE_BUDGETS.thread.perMessage;

type ThreadReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof AGENT_MESSAGE_REPLY_SELECT;
}>;

interface ThreadReplyOptions {
  readonly row: ThreadReplyRow;
  readonly message: AgentMessage;
  readonly sourceReplyId: string | null;
}

const toThreadReply = ({
  row,
  message,
  sourceReplyId,
}: ThreadReplyOptions): CircleAgentThreadReply => ({
  authorName: actorLabel(row.author),
  authorKind: row.author.kind,
  header: message.header,
  text: message.body,
  truncated: message.truncated,
  createdAt: row.saidAt ?? row.createdAt,
  isSource: row.id === sourceReplyId,
  reactions: Array.map(message.reactions, ({ label, count, names, fromPeople }) => ({
    emoji: label,
    count,
    names,
    fromPeople,
  })),
  surfaced: message.notes,
});

interface LoadCircleAgentThreadOptions {
  readonly postId: string;
  readonly threadRootId: string;
  readonly sourceReplyId: string | null;
  readonly audience: Audience;
  readonly viewer: TurnUser;
}

export const loadCircleAgentThread = Effect.fn("circleAgent.loadThread")(function* ({
  postId,
  threadRootId,
  sourceReplyId,
  audience,
  viewer,
}: LoadCircleAgentThreadOptions) {
  const db = yield* PrismaService;

  const underRoot = { ...PUBLISHED_COMMENT, postId, repliesToId: threadRootId };
  const [root, recent, total] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment
        .findFirst({
          where: { ...PUBLISHED_COMMENT, id: threadRootId, postId },
          select: AGENT_MESSAGE_REPLY_SELECT,
        })
        .pipe(Effect.map(Option.fromNullable)),
      db.teamMessageBoardPostComment.findMany({
        where: underRoot,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: CIRCLE_AGENT_THREAD_REPLY_LIMIT,
        select: AGENT_MESSAGE_REPLY_SELECT,
      }),
      db.teamMessageBoardPostComment.count({ where: underRoot }),
    ],
    { concurrency: "unbounded" },
  );

  const rows = Option.map(root, (rootRow) => Array.prepend(Array.reverse(recent), rootRow));
  const threadRows = Option.getOrElse(rows, Array.empty);
  const messages = yield* loadAgentMessages({
    rows: Array.map(threadRows, replyMessageInput),
    audience,
    viewer: Option.some(viewer),
    budget: AGENT_MESSAGE_BUDGETS.thread,
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.thread_reply_count": recent.length,
    "circle_agent.thread_reply_total": total,
  });

  return Option.map(
    rows,
    (present): LoadedCircleAgentThread => ({
      replies: Array.zipWith(present, messages, (row, message) =>
        toThreadReply({ row, message, sourceReplyId }),
      ),
      omittedCount: total - recent.length,
      imageIds: messageImageIds(present),
    }),
  );
});
