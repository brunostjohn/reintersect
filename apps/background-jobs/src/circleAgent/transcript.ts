import type { JSONContent } from "@tiptap/core";
import type { CircleAgentThread, CircleAgentThreadReply } from "./contextTypes";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { actorLabel, briefText } from "#ai/execute/text";

export const CIRCLE_AGENT_THREAD_REPLY_LIMIT = 20;

export const CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS = 1500;

const THREAD_REPLY_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type ThreadReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof THREAD_REPLY_SELECT;
}>;

const boundedText = (content: ThreadReplyRow["content"]) => {
  const text = String.trim(briefText(agentDocToMarkdown(content as JSONContent)));
  const truncated = text.length > CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS;

  return {
    text: truncated ? String.trimEnd(text.slice(0, CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS)) : text,
    truncated,
  };
};

const toThreadReply =
  (sourceReplyId: string | null) =>
  (row: ThreadReplyRow): CircleAgentThreadReply => ({
    authorName: actorLabel(row.author),
    authorKind: row.author.kind,
    ...boundedText(row.content),
    createdAt: row.createdAt,
    isSource: row.id === sourceReplyId,
  });

interface LoadCircleAgentThreadOptions {
  readonly postId: string;
  readonly threadRootId: string;
  readonly sourceReplyId: string | null;
}

export const loadCircleAgentThread = Effect.fn("circleAgent.loadThread")(function* ({
  postId,
  threadRootId,
  sourceReplyId,
}: LoadCircleAgentThreadOptions) {
  const db = yield* PrismaService;

  const underRoot = { postId, repliesToId: threadRootId };
  const [root, recent, total] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment
        .findFirst({ where: { id: threadRootId, postId }, select: THREAD_REPLY_SELECT })
        .pipe(Effect.map(Option.fromNullable)),
      db.teamMessageBoardPostComment.findMany({
        where: underRoot,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: CIRCLE_AGENT_THREAD_REPLY_LIMIT,
        select: THREAD_REPLY_SELECT,
      }),
      db.teamMessageBoardPostComment.count({ where: underRoot }),
    ],
    { concurrency: "unbounded" },
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.thread_reply_count": recent.length,
    "circle_agent.thread_reply_total": total,
  });

  return Option.map(
    root,
    (rootRow): CircleAgentThread => ({
      replies: pipe(
        Array.reverse(recent),
        Array.prepend(rootRow),
        Array.map(toThreadReply(sourceReplyId)),
      ),
      omittedCount: total - recent.length,
    }),
  );
});
