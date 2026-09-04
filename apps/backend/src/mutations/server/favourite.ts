import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  AddFavouriteArgsSchema,
  favouriteClientMutators,
  RemoveFavouriteArgsSchema,
  ReorderFavouriteArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const ownedFavourites = (memberId: string) =>
  builder.memberFavourite.where("ownerId", "=", memberId).orderBy("position", "asc");

interface FavouriteRow {
  id: string;
  teamId: string | null;
  personId: string | null;
  memberAgentConversationId: string | null;
}

const targetProperties = (row: FavouriteRow) => {
  if (row.teamId !== null) return { target_kind: "team" as const, target_id: row.teamId };
  if (row.personId !== null) return { target_kind: "person" as const, target_id: row.personId };
  return {
    target_kind: "conversation" as const,
    target_id: row.memberAgentConversationId ?? row.id,
  };
};

export const favouriteServerMutators = {
  add: defineServerEffectMutator(
    AddFavouriteArgsSchema,
    Effect.fn("favourite.add.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const before = yield* tx.run(ownedFavourites(ctx.memberId));
      yield* favouriteClientMutators.add.effect({ args, ctx });
      const after = yield* tx.run(ownedFavourites(ctx.memberId));
      const added = after.find((row) => !before.some((existing) => existing.id === row.id));

      if (added === undefined) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("favorite_added", {
          ...targetProperties(added),
          favorite_count: after.length,
          $insert_id: `favorite-added-${added.id}`,
        }),
      );
    }),
  ),
  remove: defineServerEffectMutator(
    RemoveFavouriteArgsSchema,
    Effect.fn("favourite.remove.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const before = yield* tx.run(ownedFavourites(ctx.memberId));
      yield* favouriteClientMutators.remove.effect({ args, ctx });
      const after = yield* tx.run(ownedFavourites(ctx.memberId));
      const removed = before.find((row) => !after.some((remaining) => remaining.id === row.id));

      if (removed === undefined) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("favorite_removed", {
          ...targetProperties(removed),
          favorite_count: after.length,
          $insert_id: `favorite-removed-${removed.id}`,
        }),
      );
    }),
  ),
  reorder: defineServerEffectMutator(
    ReorderFavouriteArgsSchema,
    Effect.fn("favourite.reorder.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const before = yield* tx.run(ownedFavourites(ctx.memberId));
      yield* favouriteClientMutators.reorder.effect({ args, ctx });
      const after = yield* tx.run(ownedFavourites(ctx.memberId));
      const fromIndex = before.findIndex((row) => row.id === args.id);
      const toIndex = after.findIndex((row) => row.id === args.id);
      const moved = after[toIndex];

      if (moved === undefined || fromIndex === toIndex) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("favorite_moved", {
          ...targetProperties(moved),
          favorite_count: after.length,
          method: args.method,
          from_index: fromIndex,
          to_index: toIndex,
        }),
      );
    }),
  ),
};
