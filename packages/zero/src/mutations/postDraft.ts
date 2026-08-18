import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

const PostDraftSnapshotArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  title: Schema.Any,
  content: Schema.Any,
  teamId: Schema.NullOr(Cuid2Schema),
  updatedAt: Schema.Number,
});

const ownedDraft = (id: string, memberId: string) =>
  builder.postDraft.where("id", "=", id).where("memberId", "=", memberId).one();

export const postDraftClientMutators = {
  promote: defineEffectMutator(
    PostDraftSnapshotArgsSchema,
    Effect.fn("postDraft.promote.client")(function* ({
      args: { id, title, content, teamId, updatedAt },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx.mutate.postDraft.upsert({ id, memberId, title, content, teamId, updatedAt });
    }),
  ),
  save: defineEffectMutator(
    PostDraftSnapshotArgsSchema,
    Effect.fn("postDraft.save.client")(function* ({
      args: { id, title, content, teamId, updatedAt },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx.run(ownedDraft(id, memberId)).pipe(Effect.andThen(Option.fromNullable));
      yield* tx.mutate.postDraft.update({ id, title, content, teamId, updatedAt });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({ id: Cuid2Schema }),
    Effect.fn("postDraft.delete.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const draft = yield* tx.run(ownedDraft(id, memberId)).pipe(Effect.map(Option.fromNullable));

      yield* Option.match(draft, {
        onNone: () => Effect.void,
        onSome: (existing) => tx.mutate.postDraft.delete({ id: existing.id }),
      });
    }),
  ),
};
