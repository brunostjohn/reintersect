import { type } from "arktype";
import { defineEffectMutator } from "../effect/client";
import { Effect, Option } from "effect";
import { TransactionService } from "../effect/txnService";
import { builder } from "@/zero";

export interface CreateSearchArgs {
  id: string;
  query: string;
  postId?: string;
  circleId?: string;
  memberId?: string;
  type: string;
}

export interface DeleteSearchArgs {
  id: string;
}

export const searchesClientMutators = {
  create: defineEffectMutator(
    type({
      query: "string",
      id: "string",
      postId: "string?",
      circleId: "string?",
      memberId: "string?",
      type: "string",
    }),
    Effect.fn("searches.create")(function* ({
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
    })
  ),
  delete: defineEffectMutator(
    type({
      id: "string",
    }),
    Effect.fn("searches.delete")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(builder.searchQuery.where("id", "=", id).where("memberId", "=", memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      yield* tx.mutate.searchQuery.delete({ id });
    })
  ),
};
