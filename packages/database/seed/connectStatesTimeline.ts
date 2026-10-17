import type { Prisma } from "@reintersect/database/generatedClient";
import type { CircleTimeline, SeedDecision } from "./types";
import { deriveFeedEvents, deriveReplyEvents } from "@reintersect/database/events";
import { ensureTeamHeadSql } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option, Order, pipe } from "effect";
import { earlier } from "./connectStatesKit";
import { textDocument } from "./conversations";

type ResolvedTimeline = Required<CircleTimeline>;

const findRow = <A extends { readonly id: string }>(rows: ReadonlyArray<A>, id: string) =>
  Option.getOrThrowWith(
    Array.findFirst(rows, (row) => row.id === id),
    () => new Error(`Connect seed row ${id} is missing`),
  );

const latestId = (ids: ReadonlyArray<string>) =>
  Array.match(ids, { onEmpty: () => null, onNonEmpty: Array.max(Order.string) });

const decisionEventId = ({ id, createdAt }: SeedDecision) =>
  deterministicUlid(createdAt.getTime(), `post-resolved:${id}`);

const postRows = ({ teamId, posts, replies, decisions }: ResolvedTimeline) =>
  Array.map(posts, (post) => {
    const ownReplies = Array.filter(replies, ({ postId }) => postId === post.id);
    const ownDecisions = Array.filter(decisions, ({ postId }) => postId === post.id);
    const lastTouch = pipe(
      Array.map(ownReplies, ({ createdAt, editedAt }) => editedAt ?? createdAt),
      Array.append(post.createdAt),
      Array.max(Order.Date),
    );

    return {
      post: {
        id: post.id,
        teamId,
        authorId: post.authorId,
        title: textDocument(post.title),
        content: textDocument(post.body),
        createdAt: post.createdAt,
        updatedAt: lastTouch,
      },
      counts: {
        id: post.id,
        commentCount: ownReplies.length,
        eventCount: ownReplies.length + ownDecisions.length,
        updatedAt: lastTouch,
      },
    };
  });

const writeDecisions = async (
  tx: Prisma.TransactionClient,
  { decisions, replies }: ResolvedTimeline,
) => {
  for (const decision of decisions) {
    const runId = `${decision.id}-run`;
    const repliesAtResolve = Array.filter(replies, ({ postId }) => postId === decision.postId);

    await tx.teamMessageBoardPostDecisionRun.create({
      data: {
        id: runId,
        postId: decision.postId,
        requestedByMemberId: decision.resolvedByMemberId,
        commentCountAtResolve: repliesAtResolve.length,
        resultDecisionId: decision.id,
        status: "published",
        completedAt: decision.createdAt,
        createdAt: earlier(decision.createdAt, { minutes: 1 }),
        updatedAt: decision.createdAt,
      },
    });
    await tx.teamMessageBoardPostDecision.create({
      data: {
        id: decision.id,
        postId: decision.postId,
        sourceRunId: runId,
        titleText: decision.titleText,
        document: textDocument(decision.summaryText),
        summaryText: decision.summaryText,
        resolvedById: decision.resolvedByMemberId,
        createdAt: decision.createdAt,
        updatedAt: decision.createdAt,
        participants: {
          create: Array.map(decision.ownerMemberIds, (memberId, rank) => ({
            memberId,
            rank,
            role: "action_owner" as const,
          })),
        },
      },
    });
    await tx.teamMessageBoardPost.update({
      where: { id: decision.postId },
      data: { currentDecisionId: decision.id, latestDecisionRunId: runId },
    });
  }
};

export const writeCircleTimeline = async (
  tx: Prisma.TransactionClient,
  { teamId, posts, replies = [], decisions = [] }: CircleTimeline,
) => {
  const timeline = { teamId, posts, replies, decisions };
  const feedEvents = deriveFeedEvents({
    teamId,
    posts: Array.map(posts, ({ id, createdAt }) => ({
      id,
      createdAt,
      appStreamId: null,
      promotedAt: null,
    })),
  });
  const replyEvents = Array.flatMap(posts, (post) =>
    deriveReplyEvents({
      rootPostId: post.id,
      comments: Array.filterMap(replies, ({ id, postId, createdAt, repliesToId }) =>
        postId === post.id
          ? Option.some({ id, createdAt, repliesToId: repliesToId ?? null })
          : Option.none(),
      ),
    }),
  );
  const decisionEvents = Array.map(decisions, (decision) => ({
    id: decisionEventId(decision),
    kind: "postResolved" as const,
    rootPostId: decision.postId,
    sortPath: decisionEventId(decision),
    decisionId: decision.id,
    actorMemberId: decision.resolvedByMemberId,
  }));
  const activity = [
    ...Array.map(feedEvents, ({ id, postId }) => {
      const post = findRow(posts, postId);

      return { id, createdAt: post.createdAt, teamId, postId, actorId: post.authorId };
    }),
    ...Array.map(replyEvents, ({ id, rootPostId, replyId }) => {
      const reply = findRow(replies, replyId);

      return {
        id,
        createdAt: reply.createdAt,
        teamId,
        postId: rootPostId,
        replyId,
        actorId: reply.authorId,
      };
    }),
    ...Array.map(decisions, (decision) => ({
      id: decisionEventId(decision),
      createdAt: decision.createdAt,
      teamId,
      postId: decision.postId,
      actorId: decision.resolvedByMemberId,
    })),
  ];

  const rows = postRows(timeline);

  await tx.teamMessageBoardPost.createMany({ data: Array.map(rows, ({ post }) => post) });
  await tx.teamMessageBoardPostCounts.createMany({ data: Array.map(rows, ({ counts }) => counts) });
  await tx.teamMessageBoardPostComment.createMany({
    data: Array.map(replies, (reply) => ({
      id: reply.id,
      postId: reply.postId,
      teamId,
      authorId: reply.authorId,
      content: textDocument(reply.text),
      repliesToId: reply.repliesToId ?? null,
      internal: reply.internal ?? false,
      createdAt: reply.createdAt,
      updatedAt: reply.editedAt ?? reply.createdAt,
      editedAt: reply.editedAt ?? null,
    })),
  });
  await writeDecisions(tx, timeline);
  await tx.teamMessageBoardPostEvent.createMany({
    data: [
      ...Array.map(replyEvents, (event) => ({ ...event, kind: "reply" as const })),
      ...decisionEvents,
    ],
  });
  await tx.teamMessageBoardEvent.createMany({
    data: Array.map(feedEvents, (event) => ({
      ...event,
      activitySortPath:
        latestId(
          Array.filterMap(activity, ({ id, postId }) =>
            postId === event.postId ? Option.some(id) : Option.none(),
          ),
        ) ?? event.sortPath,
    })),
  });
  await tx.teamMessageBoardActivity.createMany({ data: activity });
  await tx.$queryRaw(ensureTeamHeadSql([teamId]));
  await tx.teamHead.update({
    where: { id: teamId },
    data: {
      postCount: posts.length,
      eventCount: feedEvents.length,
      latestActivityId: latestId(Array.map(activity, ({ id }) => id)),
    },
  });
};
