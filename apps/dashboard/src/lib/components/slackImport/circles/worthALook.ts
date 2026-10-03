import type { CircleDraftChannel } from "./types";
import { Array, Order } from "effect";
import { CHANNEL_NAME_ORDER } from "./circleDraftGroup";

type ReviewCandidate = Pick<
  CircleDraftChannel,
  "name" | "needsReview" | "memberSlackIds" | "recentMessageCount"
>;

export const WORTH_A_LOOK_LIMIT = 25;

export const reviewImpact = ({
  memberSlackIds,
  recentMessageCount,
}: Pick<ReviewCandidate, "memberSlackIds" | "recentMessageCount">) =>
  memberSlackIds.length * (recentMessageCount ?? 1);

export const WORTH_A_LOOK_ORDER = Order.combine<ReviewCandidate>(
  Order.mapInput(Order.reverse(Order.number), reviewImpact),
  CHANNEL_NAME_ORDER,
);

export const reviewCandidates = <C extends ReviewCandidate>(channels: Iterable<C>) =>
  Array.sort(
    Array.filter(Array.fromIterable(channels), ({ needsReview }) => needsReview),
    WORTH_A_LOOK_ORDER,
  );
