import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  activePersonPins,
  MovePinnedPersonArgsSchema,
  PersonPinArgsSchema,
  PinPersonArgsSchema,
  personPinClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const pinnedPersonIds = (ctx: SessionCtx) =>
  Effect.flatMap(TransactionService, (tx) => tx.run(activePersonPins(ctx))).pipe(
    Effect.map(Array.map(({ pinnedMemberId }) => pinnedMemberId)),
  );

export const personPinServerMutators = {
  pin: defineServerEffectMutator(
    PinPersonArgsSchema,
    Effect.fn("personPin.pin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedPersonIds(ctx);
      yield* personPinClientMutators.pin.effect({ args, ctx });
      const after = yield* pinnedPersonIds(ctx);

      if (Array.contains(before, args.personId) || !Array.contains(after, args.personId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("person_pinned", {
          target_member_id: args.personId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  unpin: defineServerEffectMutator(
    PersonPinArgsSchema,
    Effect.fn("personPin.unpin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedPersonIds(ctx);
      yield* personPinClientMutators.unpin.effect({ args, ctx });
      const after = yield* pinnedPersonIds(ctx);

      if (!Array.contains(before, args.personId) || Array.contains(after, args.personId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("person_unpinned", {
          target_member_id: args.personId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  move: defineServerEffectMutator(
    MovePinnedPersonArgsSchema,
    Effect.fn("personPin.move.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedPersonIds(ctx);
      yield* personPinClientMutators.move.effect({ args, ctx });

      if (!Array.contains(before, args.personId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("person_pin_moved", {
          target_member_id: args.personId,
          method: args.method,
        }),
      );
    }),
  ),
};
