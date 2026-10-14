import type { JSONContent } from "@tiptap/core";
import type { SurfacedNotes } from "#ai/tools/surfacedNotes";
import type {
  CircleAgentReaction,
  CircleAgentThread,
  CircleAgentThreadReply,
} from "./contextTypes";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { actorLabel, briefText } from "#ai/execute/text";
import { loadSurfacedNotes, surfacedFor } from "#ai/tools/surfacedNotes";
import { loadThreadReactions } from "./threadReactions";

export const CIRCLE_AGENT_THREAD_REPLY_LIMIT = 20;

export const CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS = 1500;

const THREAD_REPLY_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  saidAt: true,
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

interface ThreadReplyContext {
  readonly sourceReplyId: string | null;
  readonly reactions: ReadonlyMap<string, ReadonlyArray<CircleAgentReaction>>;
  readonly surfaced: SurfacedNotes;
}

const toThreadReply =
  ({ sourceReplyId, reactions, surfaced }: ThreadReplyContext) =>
  (row: ThreadReplyRow): CircleAgentThreadReply => ({
    authorName: actorLabel(row.author),
    authorKind: row.author.kind,
    ...boundedText(row.content),
    createdAt: row.saidAt ?? row.createdAt,
    isSource: row.id === sourceReplyId,
    reactions: reactions.get(row.id) ?? [],
    surfaced: surfacedFor(surfaced, row.id),
  });

interface LoadCircleAgentThreadOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly threadRootId: string;
  readonly sourceReplyId: string | null;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const loadCircleAgentThread = Effect.fn("circleAgent.loadThread")(function* ({
  organizationId,
  postId,
  threadRootId,
  sourceReplyId,
  circleWhere,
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

  const rows = Option.map(root, (rootRow) => Array.prepend(Array.reverse(recent), rootRow));
  const replyIds = Array.map(Option.getOrElse(rows, Array.empty), ({ id }) => id);
  const [reactions, surfaced] = yield* Effect.all(
    [
      loadThreadReactions({ orgId: organizationId, replyIds }),
      loadSurfacedNotes({ messageIds: replyIds, circleWhere }),
    ],
    { concurrency: 2 },
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.thread_reply_count": recent.length,
    "circle_agent.thread_reply_total": total,
  });

  return Option.map(
    rows,
    (threadRows): CircleAgentThread => ({
      replies: Array.map(threadRows, toThreadReply({ sourceReplyId, reactions, surfaced })),
      omittedCount: total - recent.length,
    }),
  );
});
