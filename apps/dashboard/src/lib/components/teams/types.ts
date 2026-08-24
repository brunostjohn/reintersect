import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

type CircleFeedPost = NonNullable<
  NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number]["post"]
>;

export type CirclePost = Omit<CircleFeedPost, "activity"> & {
  readonly activity?: CircleFeedPost["activity"];
};
