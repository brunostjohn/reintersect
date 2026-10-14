import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  CircleTeamArgsSchema,
  circleMembershipClientMutators,
  MovePinnedCircleArgsSchema,
  PinCircleArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const pinnedTeamIds = (memberId: string) =>
  Effect.flatMap(TransactionService, (tx) =>
    tx.run(
      builder.teamMember
        .where("memberId", "=", memberId)
        .where("disabled", "=", false)
        .where("pinPosition", "IS NOT", null),
    ),
  ).pipe(Effect.map(Array.map(({ teamId }) => teamId)));

export const circleMembershipServerMutators = {
  pin: defineServerEffectMutator(
    PinCircleArgsSchema,
    Effect.fn("circleMembership.pin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedTeamIds(ctx.memberId);
      yield* circleMembershipClientMutators.pin.effect({ args, ctx });
      const after = yield* pinnedTeamIds(ctx.memberId);

      if (Array.contains(before, args.teamId) || !Array.contains(after, args.teamId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx, { circleId: args.teamId }).capture("circle_pinned", {
          target_circle_id: args.teamId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  unpin: defineServerEffectMutator(
    CircleTeamArgsSchema,
    Effect.fn("circleMembership.unpin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedTeamIds(ctx.memberId);
      yield* circleMembershipClientMutators.unpin.effect({ args, ctx });
      const after = yield* pinnedTeamIds(ctx.memberId);

      if (!Array.contains(before, args.teamId) || Array.contains(after, args.teamId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx, { circleId: args.teamId }).capture("circle_unpinned", {
          target_circle_id: args.teamId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  movePin: defineServerEffectMutator(
    MovePinnedCircleArgsSchema,
    Effect.fn("circleMembership.movePin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedTeamIds(ctx.memberId);
      yield* circleMembershipClientMutators.movePin.effect({ args, ctx });

      if (!Array.contains(before, args.teamId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx, { circleId: args.teamId }).capture("circle_pin_moved", {
          target_circle_id: args.teamId,
          method: args.method,
        }),
      );
    }),
  ),
};
