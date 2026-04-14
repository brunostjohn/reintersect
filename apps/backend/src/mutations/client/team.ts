import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { AlreadyExistsException } from "@/zero/effect/errors";

export const teamClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      name: Schema.String,
      slug: Schema.String,
      emoji: Schema.String,
      id: Schema.String,
      teamMemberId: Schema.String,
    }),
    Effect.fn("team.create.client")(function* ({
      args: { name, slug, emoji, id: teamId, teamMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const trimmedName = name.trim();
      const trimmedSlug = slug.trim();

      const existingTeam = yield* tx
        .run(builder.team.where("slug", "=", trimmedSlug).where("orgId", "=", orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (existingTeam.pipe(Option.isSome)) {
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Team with this slug already exists",
            entityName: "team",
          }),
        );
      }

      yield* tx.mutate.team.insert({
        id: teamId,
        name: trimmedName,
        slug: trimmedSlug,
        emoji,
        orgId,
      });

      yield* tx.mutate.teamMember.insert({
        id: teamMemberId,
        teamId,
        memberId,
        role: "Owner",
        disabled: false,
        subscribed: true,
        createdAt: new Date().getTime(),
        updatedAt: new Date().getTime(),
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.client")(function* ({ args: { slug }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["Owner", "Admin"]),
            )
            .where("slug", "=", slug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.team.delete({
        id: team.id,
      });
    }),
  ),
};
