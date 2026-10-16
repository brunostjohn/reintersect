import { PrismaService } from "@reintersect/database";
import { IntegrationBlockNotFoundError } from "@reintersect/effect/services";
import { Effect } from "effect";

interface RecordAppActivityOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly eventId: string;
  readonly commentId: string;
  readonly actorId: string;
  readonly createdAt: Date;
}

export const recordAppActivity = Effect.fn("appReplies.recordActivity")(function* ({
  teamId,
  postId,
  eventId,
  commentId,
  actorId,
  createdAt,
}: RecordAppActivityOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardActivity.create({
    data: { id: eventId, createdAt, teamId, postId, replyId: commentId, actorId },
  });
  yield* db.teamMessageBoardEvent.updateMany({
    where: { postId, OR: [{ activitySortPath: null }, { activitySortPath: { lt: eventId } }] },
    data: { activitySortPath: eventId },
  });
  yield* db.team.updateMany({
    where: { id: teamId, OR: [{ latestActivityId: null }, { latestActivityId: { lt: eventId } }] },
    data: { latestActivityId: eventId },
  });
});

export type AppBlockHost =
  | {
      readonly teamId: string;
      readonly postId: string | null;
      readonly commentId: string;
    }
  | { readonly messageId: string };

interface ClaimPendingBlockOptions {
  readonly blockId: string;
  readonly host: AppBlockHost;
}

export const claimPendingBlock = Effect.fn("appReplies.claimPendingBlock")(function* ({
  blockId,
  host,
}: ClaimPendingBlockOptions) {
  const db = yield* PrismaService;

  const claimed = yield* db.integrationBlock.updateMany({
    where: { id: blockId, postId: null, commentId: null, messageId: null, removedAt: null },
    data: { ...host, invocationId: null },
  });

  if (claimed.count === 0) return yield* new IntegrationBlockNotFoundError({ blockId });
});
