import type { DefaultContext } from "@reintersect/database/zero";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { CircleJoinLog } from "@reintersect/zero/mutations";
import { Effect } from "effect";

export const circleJoinLog = (ctx: DefaultContext) =>
  Effect.map(AnalyticsService, (analytics) =>
    CircleJoinLog.of({
      joined: ({ teamId, source }) =>
        defer(
          analytics.sessionFromCtx(ctx, { circleId: teamId }).capture("circle_joined", {
            target_circle_id: teamId,
            source,
          }),
        ).pipe(Effect.ignore),
    }),
  );
