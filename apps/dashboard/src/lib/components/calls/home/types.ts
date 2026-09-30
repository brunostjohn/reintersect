import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type UpcomingCall = QueryResultType<typeof queries.calls.upcomingForMember>[number];
