import { TransactionService } from "@reintersect/effect/clientServices";
import { apiKeyLifecycle, getApiKeyMemberId } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";

export const SoftDeleteApiKeyArgsSchema = Schema.Struct({
  id: Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(128)),
});

export const apiKeyClientMutators = {
  softDelete: defineEffectMutator(
    SoftDeleteApiKeyArgsSchema,
    Effect.fn("apiKey.softDelete.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;
      const key = yield* tx
        .run(
          builder.apikey
            .where("id", "=", id)
            .where("userId", "=", ctx.userId)
            .where("deletedAt", "IS", null)
            .one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.map(Option.filter((row) => getApiKeyMemberId(row.metadata) === ctx.memberId)),
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.fail(new NotAllowedException({ message: "API key not found" })),
              onSome: Effect.succeed,
            }),
          ),
        );
      const lifecycle = apiKeyLifecycle(
        { enabled: key.enabled, expiresAtMillis: key.expiresAt ?? null },
        now,
      );

      yield* Effect.when(
        Effect.fail(
          new NotAllowedException({ message: "Only revoked or expired API keys can be deleted" }),
        ),
        () => lifecycle === "active",
      );

      yield* tx.mutate.apikey.update({
        id,
        enabled: false,
        deletedAt: now,
        deletedByMemberId: ctx.memberId,
        updatedAt: now,
      });
    }),
  ),
};
