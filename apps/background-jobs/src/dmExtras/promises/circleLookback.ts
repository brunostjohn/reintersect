import type { PromiseCursor } from "#dmExtras/structure";
import { PROMISE_CONTEXT_MAX } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Order } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const LOOKBACK_CONCURRENCY = 4;

interface Stamped {
  readonly createdAt: Date;
  readonly id: string;
}

const chronological = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: Stamped) => createdAt),
  Order.mapInput(Order.string, ({ id }: Stamped) => id),
);

export interface CircleLookbackOptions {
  readonly teamId: string;
  readonly postIds: ReadonlyArray<string | null>;
  readonly through: PromiseCursor;
}

export const loadCircleLookback = Effect.fn("dmExtras.promises.circleLookback")(function* ({
  teamId,
  postIds,
  through,
}: CircleLookbackOptions) {
  const db = yield* PrismaService;

  const conversations = yield* Effect.forEach(
    Array.dedupe(postIds),
    (postId) =>
      db.teamMessageBoardPostComment.findMany({
        where: {
          ...PUBLISHED_COMMENT,
          teamId,
          postId,
          streamEntry: { isNot: null },
          saidAt: null,
          OR: [
            { createdAt: { lt: through.at } },
            { createdAt: through.at, id: { lte: through.id } },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PROMISE_CONTEXT_MAX,
        select: STRUCTURING_MESSAGE_SELECT,
      }),
    { concurrency: LOOKBACK_CONCURRENCY },
  );

  return Array.map(Array.sort(Array.flatten(conversations), chronological), toStructuringMessage);
});
