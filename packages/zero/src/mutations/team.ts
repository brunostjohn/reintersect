import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException } from "#effect/errors";

export const TEAM_DESCRIPTION_MAX_LENGTH = 500;

export const CircleDescriptionSchema = Schema.NullOr(
  Schema.Trim.pipe(Schema.maxLength(TEAM_DESCRIPTION_MAX_LENGTH)),
);

const provisionTeamMembersForEveryone = Effect.fn("provisionTeamMembersForEveryone")(function* (
  teamId: string,
  orgId: string,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const activeOrgMembers = yield* tx.run(
    builder.member.where("organizationId", "=", orgId).where("deactivated", "=", false),
  );

  const existingTeamMembers = yield* tx.run(builder.teamMember.where("teamId", "=", teamId));

  const existingByMemberId = pipe(
    existingTeamMembers,
    Array.map((teamMember) => [teamMember.memberId, teamMember] as const),
    HashMap.fromIterable,
  );

  const toReactivate = pipe(
    activeOrgMembers,
    Array.filterMap((member) =>
      pipe(
        HashMap.get(existingByMemberId, member.id),
        Option.filter(({ disabled }) => disabled),
        Option.map(({ id }) => ({
          id,
          disabled: false,
          subscribed: true,
          updatedAt: now,
        })),
      ),
    ),
  );

  const toInsert = pipe(
    activeOrgMembers,
    Array.filter((member) => !HashMap.has(existingByMemberId, member.id)),
    Array.map((member) => ({
      id: createId(),
      memberId: member.id,
      teamId,
      disabled: false,
      role: "member" as const,
      subscribed: true,
      createdAt: now,
      updatedAt: now,
    })),
  );

  yield* tx.mutate.teamMember
    .updateMany(toReactivate)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(toReactivate)));
  yield* tx.mutate.teamMember
    .insertMany(toInsert)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(toInsert)));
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
      const now = yield* Clock.currentTimeMillis;
      const existingTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.fail(
        new AlreadyExistsException({
          message: "Team with this slug already exists",
          entityName: "team",
        }),
      ).pipe(Effect.when(() => Option.isSome(existingTeam)));

      yield* tx.mutate.team.insert({
        id: teamId,
        name,
        slug,
        emoji,
        orgId,
        visibility,
        postCount: 0,
        eventCount: 0,
      });

      yield* tx.mutate.teamMember.insert({
        id: teamMemberId,
        teamId,
        memberId,
        role: "owner",
        disabled: false,
        subscribed: true,
        createdAt: now,
        updatedAt: now,
      });

      yield* provisionTeamMembersForEveryone(teamId, orgId).pipe(
        Effect.when(() => visibility === "public"),
      );
    }),
  ),
  updateDescription: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      description: CircleDescriptionSchema,
    }),
    Effect.fn("team.updateDescription.client")(function* ({
      args: { id, description },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.team
            .where("id", "=", id)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["owner", "admin"]),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.team.update({
        id,
        description: description || null,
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
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["owner", "admin"]),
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
            updatedAt: now,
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
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["owner", "admin"]),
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
