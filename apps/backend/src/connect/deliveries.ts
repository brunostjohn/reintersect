import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export interface CancelPendingDeliveriesOptions {
  readonly peerId: string;
  readonly now: Date;
}

export const cancelPendingDeliveries = Effect.fn("connect.cancelPendingDeliveries")(function* ({
  peerId,
  now,
}: CancelPendingDeliveriesOptions) {
  const db = yield* PrismaService;

  return yield* db.connectDelivery.updateMany({
    where: { targetPeerId: peerId, state: "pending" },
    data: { state: "cancelled", finishedAt: now, attemptStartedAt: null },
  });
});
