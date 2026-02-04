import { defineEffectMutator } from "@/zero/effect/client";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { TransactionService } from "@/zero/effect/txnService";
import { builder } from "@/zero";
import { AlreadyExistsException } from "@/zero/effect/errors";

export const teamClientMutators = {
  create: defineEffectMutator(
    type({
      name: "string",
      slug: "string",
      emoji: "string",
      id: "string",
      teamMemberId: "string",
    }),
    Effect.fn("team.create.client")(function* ({
      args: { name, slug, emoji, id: teamId, teamMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const existingTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", orgId).one())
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
        name,
        slug,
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
    type({
      slug: "string",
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
