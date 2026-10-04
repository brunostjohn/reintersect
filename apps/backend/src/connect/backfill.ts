import type { Prisma } from "@reintersect/database";
import type { ConnectBackfill } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect } from "effect";
import { DbError } from "#errors/index";

export const CONNECT_BACKFILL_WINDOW = Duration.days(30);

const BACKFILL_INSERT_BATCH = 500;

const MIRRORED_AUTHOR_KINDS = ["member", "external"] as const;

const mirroredAuthor = { kind: { in: [...MIRRORED_AUTHOR_KINDS] } };

const backfilledReactions = {
  where: { OR: [{ createdByTeamMemberId: { not: null } }, { actor: { kind: "external" } }] },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true },
} satisfies Prisma.TeamMessageBoardPost$reactionsArgs &
  Prisma.TeamMessageBoardPostComment$reactionsArgs;

const backfilledCalls = (now: number) =>
  ({
    OR: [
      { status: "scheduled", scheduledFor: { gt: new Date(now) } },
      { status: "live" },
      { status: "ended", processingStatus: "ready", recapDeletedAt: null },
    ],
  }) satisfies Prisma.CallWhereInput;

export interface InsertBackfillDeliveriesOptions {
  readonly connectionId: string;
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly teamId: string;
  readonly backfill: ConnectBackfill;
  readonly now: number;
}

export const insertBackfillDeliveries = Effect.fn("connect.insertBackfillDeliveries")(function* ({
  connectionId,
  sourcePeerId,
  targetPeerId,
  teamId,
  backfill,
  now,
}: InsertBackfillDeliveriesOptions) {
  const db = yield* PrismaService;

  if (backfill === "none") return 0;

  const since =
    backfill === "days30" ? new Date(now - Duration.toMillis(CONNECT_BACKFILL_WINDOW)) : undefined;

  const posts = yield* db.teamMessageBoardPost
    .findMany({
      where: { teamId, author: mirroredAuthor, createdAt: { gte: since } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        reactions: backfilledReactions,
        comments: {
          where: { internal: false, author: mirroredAuthor },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { id: true, reactions: backfilledReactions },
        },
        calls: {
          where: backfilledCalls(now),
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { id: true },
        },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the backfill history" })));

  const delivery = { connectionId, sourcePeerId, targetPeerId, op: "backfill" as const };

  const reactionRows = (postId: string, reactions: ReadonlyArray<{ readonly id: string }>) =>
    Array.map(reactions, (reaction) => ({
      ...delivery,
      objectKind: "reaction" as const,
      sourceRowId: reaction.id,
      sourceRootId: postId,
    }));

  const rows = Array.flatMap(posts, (post) => [
    { ...delivery, objectKind: "post" as const, sourceRowId: post.id, sourceRootId: post.id },
    ...reactionRows(post.id, post.reactions),
    ...Array.flatMap(post.comments, (reply) => [
      {
        ...delivery,
        objectKind: "reply" as const,
        sourceRowId: reply.id,
        sourceRootId: post.id,
      },
      ...reactionRows(post.id, reply.reactions),
    ]),
    ...Array.map(post.calls, (call) => ({
      ...delivery,
      objectKind: "call" as const,
      sourceRowId: call.id,
      sourceRootId: post.id,
    })),
  ]);

  yield* Effect.forEach(
    Array.chunksOf(rows, BACKFILL_INSERT_BATCH),
    (batch) =>
      db.connectDelivery
        .createMany({ data: [...batch] })
        .pipe(
          Effect.mapError(
            () => new DbError({ message: "Failed to queue the backfill deliveries" }),
          ),
        ),
    { discard: true },
  );

  yield* Effect.annotateCurrentSpan({ "connect.backfill": backfill, "connect.rows": rows.length });

  return rows.length;
});
