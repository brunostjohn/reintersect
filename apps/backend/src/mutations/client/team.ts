import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { AlreadyExistsException } from "@/zero/effect/errors";

const provisionTeamMembersForEveryone = Effect.fn("provisionTeamMembersForEveryone")(function* (
  teamId: string,
  orgId: string,
) {
  const tx = yield* TransactionService;

  const activeOrgMembers = yield* tx.run(
    builder.member.where("organizationId", "=", orgId).where("deactivated", "=", false),
  );

  const existingTeamMembers = yield* tx.run(builder.teamMember.where("teamId", "=", teamId));

  const existingByMemberId = new Map(existingTeamMembers.map((tm) => [tm.memberId, tm]));

  const toReactivate = pipe(
    activeOrgMembers,
    Array.filterMap((m) => {
      const existing = existingByMemberId.get(m.id);
      if (existing?.disabled) {
        return Option.some({
          id: existing.id,
          disabled: false,
          subscribed: true,
          updatedAt: Date.now(),
        });
      }
      return Option.none();
    }),
  );

  const toInsert = pipe(
    activeOrgMembers,
    Array.filter((m) => !existingByMemberId.has(m.id)),
    Array.map((m) => ({
      id: createId(),
      memberId: m.id,
      teamId,
      disabled: false,
      role: "member" as const,
      subscribed: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })),
  );

  if (toReactivate.length > 0) {
    yield* tx.mutate.teamMember.updateMany(toReactivate);
  }

  if (toInsert.length > 0) {
    yield* tx.mutate.teamMember.insertMany(toInsert);
  }
});

export const teamClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      name: Schema.Trim.pipe(Schema.nonEmptyString()),
      slug: Schema.Trim.pipe(Schema.nonEmptyString()),
      emoji: Schema.Trim.pipe(Schema.nonEmptyString()),
      id: Cuid2Schema,
      teamMemberId: Cuid2Schema,
      visibility: Schema.Union(
        Schema.Literal("public"),
        Schema.Literal("private"),
        Schema.Literal("connect"),
      ),
    }),
    Effect.fn("team.create.client")(function* ({
      args: { name, slug, emoji, id: teamId, teamMemberId, visibility },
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
        visibility,
      });

      yield* tx.mutate.teamMember.insert({
        id: teamMemberId,
        teamId,
        memberId,
        role: "owner",
        disabled: false,
        subscribed: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      if (visibility === "public") {
        yield* provisionTeamMembersForEveryone(teamId, orgId);
      }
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
                .where("role", "IN", ["owner", "admin"]),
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
  transitionToPrivate: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("team.transitionToPrivate.client")(function* ({
      args: { id: teamId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists(
              "teamMembers",
              (q) =>
                q
                  .where("memberId", "=", memberId)
                  .where("disabled", "=", false)
                  .where("role", "IN", ["owner", "admin"]),
              { scalar: true },
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const nonAdminNonOwnerMembers = yield* tx.run(
        builder.teamMember.where("teamId", "=", teamId).where("role", "NOT IN", ["owner", "admin"]),
      );

      const nonAdminNonOwnerMemberIds = pipe(
        nonAdminNonOwnerMembers,
        Array.map(({ id }) => id),
      );

      yield* tx.mutate.teamMember.updateMany(
        pipe(
          nonAdminNonOwnerMemberIds,
          Array.map((id) => ({
            id,
            disabled: true,
            subscribed: false,
            updatedAt: Date.now(),
          })),
        ),
      );

      yield* tx.mutate.team.update({
        id: teamId,
        visibility: "private",
      });
    }),
  ),
  transitionToPublic: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("team.transitionToPublic.client")(function* ({
      args: { id: teamId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists(
              "teamMembers",
              (q) =>
                q
                  .where("memberId", "=", memberId)
                  .where("disabled", "=", false)
                  .where("role", "IN", ["owner", "admin"]),
              { scalar: true },
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* provisionTeamMembersForEveryone(teamId, orgId);

      yield* tx.mutate.team.update({
        id: teamId,
        visibility: "public",
      });
    }),
  ),
};
