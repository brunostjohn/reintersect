import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { SearchResultTypeSchema, SearchSurfaceSchema } from "#helpers/search";

export const searchesClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      query: Schema.String,
      id: Schema.String,
      type: SearchResultTypeSchema,
      surface: SearchSurfaceSchema,
      postId: Schema.optional(Schema.String),
      circleId: Schema.optional(Schema.String),
      memberId: Schema.optional(Schema.String),
      decisionId: Schema.optional(Schema.String),
      fileUploadId: Schema.optional(Schema.String),
      agentConversationId: Schema.optional(Schema.String),
      actionId: Schema.optional(Schema.String),
      appId: Schema.optional(Schema.String),
      createdAt: Schema.Int,
    }),
    Effect.fn("searches.create.client")(function* ({
      args: {
        query,
        id,
        type,
        surface,
        postId,
        circleId,
        memberId: searchMemberId,
        decisionId,
        fileUploadId,
        agentConversationId,
        actionId,
        createdAt,
      },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.searchQuery.insert({
        id,
        query,
        memberId,
        type,
        surface,
        selectedPostId: postId,
        selectedCircleId: circleId,
        selectedMemberId: searchMemberId,
        selectedDecisionId: decisionId,
        selectedFileUploadId: fileUploadId,
        selectedAgentConversationId: agentConversationId,
        selectedActionId: actionId,
        createdAt,
        updatedAt: createdAt,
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
