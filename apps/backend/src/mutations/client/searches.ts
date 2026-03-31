import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";

export const searchesClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      query: Schema.String,
      id: Schema.String,
      postId: Schema.optional(Schema.String),
      circleId: Schema.optional(Schema.String),
      memberId: Schema.optional(Schema.String),
      type: Schema.String,
    }),
    Effect.fn("searches.create.client")(function* ({
      args: { query, id, postId, circleId, memberId: searchMemberId, type: searchType },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.searchQuery.insert({
        id,
        query,
        memberId: memberId,
        selectedPostId: postId,
        selectedCircleId: circleId,
        selectedMemberId: searchMemberId,
        type: searchType,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
    }),
    Effect.fn("searches.delete.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(builder.searchQuery.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.searchQuery.delete({ id });
    }),
  ),
};
