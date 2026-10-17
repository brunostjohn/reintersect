import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { adjustPostCounts } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";

const POST_BATCH_SIZE = 100;

interface MentionCandidate {
  sourcePostId: string;
  sourceCommentId: string | null;
  targetPostId: string;
  actorMemberId: string;
  sourceOrgId: string;
  mentionedAt: number;
}

interface AuthorizedMentionCandidate extends MentionCandidate {
  targetTeamId: string;
}

interface MentionCandidatesOptions {
  sourcePostId: string;
  sourceOrgId: string;
  actorMemberId: string;
  sourceCommentId: string | null;
  mentionedAt: number;
  content: unknown;
}

interface BackfillState {
  cursor: string | null;
  done: boolean;
  scannedPosts: number;
  createdEvents: number;
}

export interface PostMentionBackfillResult {
  scannedPosts: number;
  createdEvents: number;
}

const candidateOrder = Order.combineAll([
  Order.mapInput(Order.string, (candidate: MentionCandidate) => candidate.sourcePostId),
  Order.mapInput(Order.string, (candidate: MentionCandidate) => candidate.targetPostId),
  Order.mapInput(Order.number, (candidate: MentionCandidate) => candidate.mentionedAt),
  Order.mapInput(Order.string, (candidate: MentionCandidate) => candidate.sourceCommentId ?? ""),
]);

const mentionCandidates = ({
  sourcePostId,
  sourceOrgId,
  actorMemberId,
  sourceCommentId,
  mentionedAt,
  content,
}: MentionCandidatesOptions): readonly MentionCandidate[] =>
  pipe(
    getMentionedPostIds(content as JSONContent),
    Array.filter((targetPostId) => targetPostId !== sourcePostId),
    Array.map((targetPostId) => ({
      sourcePostId,
      sourceCommentId,
      targetPostId,
      actorMemberId,
      sourceOrgId,
      mentionedAt,
    })),
  );

const firstMentionCandidates = (candidates: readonly MentionCandidate[]) =>
  pipe(
    candidates,
    Array.sort(candidateOrder),
    Array.dedupeWith(
      (left, right) =>
        left.sourcePostId === right.sourcePostId && left.targetPostId === right.targetPostId,
    ),
  );

const insertMentionCandidate = Effect.fn("postMentionEventsBackfill.insert")(function* (
  candidate: AuthorizedMentionCandidate,
) {
  const db = yield* PrismaService;
  const id = deterministicUlid(
    candidate.mentionedAt,
    `post-mention:${candidate.sourcePostId}:${candidate.targetPostId}`,
  );

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${candidate.targetTeamId} FOR UPDATE`,
      );
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${candidate.targetPostId} FOR UPDATE`,
      );

      const target = yield* db.teamMessageBoardPost.findFirst({
        where: {
          id: candidate.targetPostId,
          teamId: candidate.targetTeamId,
          team: {
            orgId: candidate.sourceOrgId,
            teamMembers: {
              some: {
                memberId: candidate.actorMemberId,
                disabled: false,
                member: { deactivated: false },
              },
            },
          },
        },
        select: { id: true },
      });

      if (target === null) return 0;

      const inserted = yield* db.teamMessageBoardPostEvent.createMany({
        data: [
          {
            id,
            kind: "postMentioned",
            rootPostId: candidate.targetPostId,
            parentId: null,
            sortPath: id,
            replyId: null,
            sourcePostId: candidate.sourcePostId,
            sourceCommentId: candidate.sourceCommentId,
            actorMemberId: candidate.actorMemberId,
          },
        ],
        skipDuplicates: true,
      });

      yield* adjustPostCounts({
        postId: candidate.targetPostId,
        commentDelta: 0,
        eventDelta: 1,
      }).pipe(Effect.when(() => inserted.count === 1));

      return inserted.count;
    }),
  );
});

export const backfillPostMentionEvents = Effect.gen(function* () {
  const db = yield* PrismaService;
  const initialState: BackfillState = {
    cursor: null,
    done: false,
    scannedPosts: 0,
    createdEvents: 0,
  };

  const finalState = yield* Effect.iterate(initialState, {
    while: ({ done }) => !done,
    body: (state) =>
      Effect.gen(function* () {
        const posts = yield* db.teamMessageBoardPost.findMany({
          where: state.cursor === null ? undefined : { id: { gt: state.cursor } },
          select: {
            id: true,
            authorId: true,
            author: { select: { kind: true } },
            content: true,
            createdAt: true,
            team: { select: { orgId: true } },
            comments: {
              select: {
                id: true,
                authorId: true,
                author: { select: { kind: true } },
                content: true,
                createdAt: true,
              },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            },
          },
          orderBy: { id: "asc" },
          take: POST_BATCH_SIZE,
        });

        const candidates = firstMentionCandidates(
          pipe(
            posts,
            Array.flatMap((post) =>
              pipe(
                [
                  { ...post, sourceCommentId: null },
                  ...pipe(
                    post.comments,
                    Array.map((comment) => ({ ...comment, sourceCommentId: comment.id })),
                  ),
                ],
                Array.filter((source) => source.author.kind === "member"),
                Array.flatMap((source) =>
                  mentionCandidates({
                    sourcePostId: post.id,
                    sourceOrgId: post.team.orgId,
                    actorMemberId: source.authorId,
                    sourceCommentId: source.sourceCommentId,
                    mentionedAt: source.createdAt.getTime(),
                    content: source.content,
                  }),
                ),
              ),
            ),
          ),
        );
        const targetIds = HashSet.fromIterable(
          pipe(
            candidates,
            Array.map(({ targetPostId }) => targetPostId),
          ),
        );
        const actorMemberIds = HashSet.fromIterable(
          pipe(
            candidates,
            Array.map(({ actorMemberId }) => actorMemberId),
          ),
        );
        const targets = yield* db.teamMessageBoardPost.findMany({
          where: { id: { in: Array.fromIterable(targetIds) } },
          select: {
            id: true,
            teamId: true,
            team: {
              select: {
                orgId: true,
                teamMembers: {
                  where: {
                    memberId: { in: Array.fromIterable(actorMemberIds) },
                    disabled: false,
                    member: { deactivated: false },
                  },
                  select: { memberId: true },
                },
              },
            },
          },
        });
        const targetAccess = HashMap.fromIterable(
          pipe(
            targets,
            Array.map(
              (target) =>
                [
                  target.id,
                  {
                    orgId: target.team.orgId,
                    teamId: target.teamId,
                    memberIds: HashSet.fromIterable(
                      pipe(
                        target.team.teamMembers,
                        Array.map(({ memberId }) => memberId),
                      ),
                    ),
                  },
                ] as const,
            ),
          ),
        );
        const accessibleCandidates = pipe(
          candidates,
          Array.filterMap((candidate) =>
            pipe(
              HashMap.get(targetAccess, candidate.targetPostId),
              Option.filter(
                (target) =>
                  target.orgId === candidate.sourceOrgId &&
                  HashSet.has(target.memberIds, candidate.actorMemberId),
              ),
              Option.map((target) => ({ ...candidate, targetTeamId: target.teamId })),
            ),
          ),
        );
        const createdEvents = yield* Effect.forEach(accessibleCandidates, insertMentionCandidate, {
          concurrency: 1,
        }).pipe(Effect.map(Array.reduce(0, (total, count) => total + count)));
        const scannedPosts = state.scannedPosts + posts.length;
        const totalCreatedEvents = state.createdEvents + createdEvents;

        yield* Effect.logInfo("Backfilled post mention event page", {
          scannedPosts,
          createdEvents: totalCreatedEvents,
        });

        return {
          cursor: pipe(
            posts,
            Array.last,
            Option.map((post) => post.id),
            Option.getOrNull,
          ),
          done: posts.length < POST_BATCH_SIZE,
          scannedPosts,
          createdEvents: totalCreatedEvents,
        };
      }),
  });

  return {
    scannedPosts: finalState.scannedPosts,
    createdEvents: finalState.createdEvents,
  } satisfies PostMentionBackfillResult;
});
