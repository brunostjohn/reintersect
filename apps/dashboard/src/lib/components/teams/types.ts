import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type CirclePost = NonNullable<
  NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number]["post"]
>;
