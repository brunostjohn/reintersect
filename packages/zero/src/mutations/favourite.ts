import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import { accessibleAgentConversationById, hasAccessToTeam, isActive } from "#helpers/index";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const FavouriteTargetSchema = Schema.Union(
  Schema.TaggedStruct("team", { teamId: Cuid2Schema }),
  Schema.TaggedStruct("person", { personId: Cuid2Schema }),
  Schema.TaggedStruct("conversation", { conversationId: Cuid2Schema }),
);

export type FavouriteTarget = typeof FavouriteTargetSchema.Type;

export const AddFavouriteArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  target: FavouriteTargetSchema,
  position: Schema.String,
});

export const RemoveFavouriteArgsSchema = Schema.Struct({
  target: FavouriteTargetSchema,
});

export const ReorderFavouriteArgsSchema = Schema.Struct({
  method: Schema.optional(Schema.Literal("drag", "menu")),
  id: Cuid2Schema,
  position: Schema.String,
  beforeId: Schema.NullOr(Cuid2Schema),
  afterId: Schema.NullOr(Cuid2Schema),
});

const favouriteTargetColumns = (target: FavouriteTarget) =>
  Match.valueTags(target, {
    team: ({ teamId }) => ({ teamId }),
    person: ({ personId }) => ({ personId }),
    conversation: ({ conversationId }) => ({ memberAgentConversationId: conversationId }),
  });

const ownedFavouriteByTarget = (ownerId: string, target: FavouriteTarget) => {
  const owned = builder.memberFavourite.where("ownerId", "=", ownerId);

  return Match.valueTags(target, {
    team: ({ teamId }) => owned.where("teamId", "=", teamId),
    person: ({ personId }) => owned.where("personId", "=", personId),
    conversation: ({ conversationId }) =>
      owned.where("memberAgentConversationId", "=", conversationId),
  }).one();
};

const findFavouriteByTarget = Effect.fn("favourite.findByTarget")(function* (
  ownerId: string,
  target: FavouriteTarget,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(ownedFavouriteByTarget(ownerId, target))
    .pipe(Effect.map(Option.fromNullable));
});

const requireAccessibleTarget = Effect.fn("favourite.requireAccessibleTarget")(function* (
  ctx: SessionCtx,
  target: FavouriteTarget,
) {
  const tx = yield* TransactionService;

  yield* Effect.fail(
    new NoActionsOnYourselfException({ message: "You can't add yourself to favorites." }),
  ).pipe(Effect.when(() => target._tag === "person" && target.personId === ctx.memberId));

  const accessible = yield* Match.valueTags(target, {
    team: ({ teamId }) => tx.run(hasAccessToTeam(ctx, teamId)(builder.team).one()),
    person: ({ personId }) =>
      tx.run(
        isActive(
          builder.member.where("id", "=", personId).where("organizationId", "=", ctx.orgId),
        ).one(),
      ),
    conversation: ({ conversationId }) =>
      tx.run(
        accessibleAgentConversationById(
          ctx,
          conversationId,
        )(builder.memberAgentConversation)
          .where("parentId", "IS", null)
          .one(),
      ),
  });

  yield* Effect.fail(
    new NotAllowedException({ message: "You don't have access to that item." }),
  ).pipe(Effect.when(() => accessible === undefined));
});

export const favouriteClientMutators = {
  add: defineEffectMutator(
    AddFavouriteArgsSchema,
    Effect.fn("favourite.add.client")(function* ({ args: { id, target, position }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existingById = yield* tx.run(builder.memberFavourite.where("id", "=", id).one());

      if (existingById) return;

      const existingByTarget = yield* findFavouriteByTarget(ctx.memberId, target);

      if (Option.isSome(existingByTarget)) return;

      yield* requireAccessibleTarget(ctx, target);

      const last = yield* tx.run(
        builder.memberFavourite
          .where("ownerId", "=", ctx.memberId)
          .orderBy("position", "desc")
          .one(),
      );

      yield* tx.mutate.memberFavourite.insert({
        id,
        ownerId: ctx.memberId,
        ...favouriteTargetColumns(target),
        position: resolveAppendPosition(last?.position ?? null, position),
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),

  remove: defineEffectMutator(
    RemoveFavouriteArgsSchema,
    Effect.fn("favourite.remove.client")(function* ({ args: { target }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const existing = yield* findFavouriteByTarget(memberId, target);

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberFavourite.delete({ id }),
      );
    }),
  ),

  reorder: defineEffectMutator(
    ReorderFavouriteArgsSchema,
    Effect.fn("favourite.reorder.client")(function* ({
      args: { id, position, beforeId, afterId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const owned = (rowId: string) =>
        builder.memberFavourite.where("id", "=", rowId).where("ownerId", "=", memberId).one();
      const row = yield* tx.run(owned(id)).pipe(Effect.map(Option.fromNullable));
      const neighbourPosition = Effect.fn("favourite.neighbourPosition")(function* (
        neighbourId: string | null,
      ) {
        if (neighbourId === null) return null;

        const neighbour = yield* tx.run(owned(neighbourId));

        return neighbour?.position ?? null;
      });

      yield* Effect.transposeMapOption(row, () =>
        Effect.gen(function* () {
          const before = yield* neighbourPosition(beforeId);
          const after = yield* neighbourPosition(afterId);

          yield* tx.mutate.memberFavourite.update({
            id,
            position: resolveBetweenPosition(before, after, position),
            updatedAt: now,
          });
        }),
      );
    }),
  ),
};
