import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect, Order } from "effect";

interface RecordPostResolutionActivityOptions {
  decision: {
    id: string;
    postId: string;
    createdAt: Date;
    resolvedById: string | null;
  };
  teamId: string;
}

export const lockResolutionPostInTransaction = Effect.fn("decision.lockResolutionPost")(function* (
  teamId: string,
  postId: string,
) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR UPDATE`);
  yield* db.$queryRaw(
    Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${postId} FOR UPDATE`,
  );
});

export const loadPostResolutionHistory = Effect.fn("decision.loadResolutionHistory")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const decisions = yield* db.teamMessageBoardPostDecision.findMany({
    where: { postId },
    select: {
      id: true,
      postId: true,
      createdAt: true,
      resolvedById: true,
      event: { select: { sortPath: true } },
    },
  });
  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: { rootPostId: postId, kind: { in: ["postResolved", "postDecisionUpdated"] } },
    select: { id: true, sortPath: true, kind: true },
  });
  const [firstSortPath] = Array.sort(
    [
      ...Array.map(
        decisions,
        (decision) =>
          decision.event?.sortPath ??
          deterministicUlid(decision.createdAt.getTime(), `post-resolved:${decision.id}`),
      ),
      ...Array.map(events, (event) => event.sortPath),
    ],
    Order.string,
  );

  return { decisions, events, firstSortPath };
});

export const recordPostResolutionActivityInTransaction = Effect.fn(
  "decision.recordResolutionActivity",
)(function* ({ decision, teamId }: RecordPostResolutionActivityOptions) {
  const db = yield* PrismaService;

  const id = deterministicUlid(decision.createdAt.getTime(), `post-resolved:${decision.id}`);
  const history = yield* loadPostResolutionHistory(decision.postId);
  const inserted = yield* db.teamMessageBoardPostEvent.createMany({
    data: [
      {
        id,
        kind: id === history.firstSortPath ? "postResolved" : "postDecisionUpdated",
        rootPostId: decision.postId,
        sortPath: id,
        decisionId: decision.id,
        actorMemberId: decision.resolvedById,
      },
    ],
    skipDuplicates: true,
  });

  if (inserted.count === 0) return { eventId: id, created: false };

  yield* db.teamMessageBoardPost.update({
    where: { id: decision.postId },
    data: { eventCount: { increment: 1 } },
  });
  if (decision.resolvedById === null) return { eventId: id, created: true };

  yield* db.teamMessageBoardActivity.createMany({
    data: [
      {
        id,
        createdAt: decision.createdAt,
        teamId,
        postId: decision.postId,
        actorMemberId: decision.resolvedById,
      },
    ],
    skipDuplicates: true,
  });
  yield* db.teamMessageBoardEvent.updateMany({
    where: {
      postId: decision.postId,
      OR: [{ activitySortPath: null }, { activitySortPath: { lt: id } }],
    },
    data: { activitySortPath: id },
  });
  yield* db.team.updateMany({
    where: {
      id: teamId,
      OR: [{ latestActivityId: null }, { latestActivityId: { lt: id } }],
    },
    data: { latestActivityId: id },
  });

  return { eventId: id, created: true };
});
