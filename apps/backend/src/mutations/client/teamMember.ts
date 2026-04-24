import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import {
  AlreadyExistsException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "@/zero/effect/errors";
import { bySlug, isTeamAdminOrOwner } from "@/zero/helpers";

export const teamMemberClientMutators = {
  add: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("teamMember.add.client")(function* ({
      args: { teamSlug, memberId: addedMemberId, id },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          bySlug(
            { orgId },
            teamSlug,
          )(builder.team)
            .whereExists("teamMembers", isTeamAdminOrOwner({ memberId }))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot add a member to a public team" }),
        );
      }

      const existingMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", addedMemberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (existingMember.pipe(Option.isSome)) {
        const member = yield* existingMember;
        if (member.disabled) {
          // Re-enable a previously disabled member
          yield* tx.mutate.teamMember.update({
            id: member.id,
            disabled: false,
            role: "member",
            updatedAt: Date.now(),
          });
          return;
        }
        // Member exists and is not disabled
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Member already in team",
            entityName: "teamMember",
          }),
        );
      }

      yield* tx.mutate.teamMember.insert({
        id,
        teamId: team.id,
        memberId: addedMemberId,
        role: "member",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        disabled: false,
        subscribed: false,
      });
    }),
  ),
  batchAdd: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
      members: Schema.Array(
        Schema.Struct({
          memberId: Schema.String,
          role: Schema.Literal("admin", "member"),
        }),
      ),
    }),
    Effect.fn("teamMember.batchAdd.client")(function* ({
      args: { slug, members },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          bySlug(
            { orgId },
            slug,
          )(builder.team)
            .whereExists("teamMembers", isTeamAdminOrOwner({ memberId }))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot add members to a public team" }),
        );
      }

      const existingMembers = yield* tx.run(builder.teamMember.where("teamId", "=", team.id));

      for (const entry of members) {
        const existing = existingMembers.find((m) => m.memberId === entry.memberId);

        if (existing) {
          if (existing.disabled) {
            yield* tx.mutate.teamMember.update({
              id: existing.id,
              disabled: false,
              role: entry.role,
              updatedAt: Date.now(),
            });
          }
          continue;
        }

        yield* tx.mutate.teamMember.insert({
          id: createId(),
          teamId: team.id,
          memberId: entry.memberId,
          role: entry.role,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          disabled: false,
          subscribed: false,
        });
      }
    }),
  ),
  remove: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.remove.client")(function* ({
      args: { teamSlug, memberId: removedMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      if (removedMemberId === memberId) {
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot remove yourself from team" }),
        );
      }

      const team = yield* tx
        .run(
          bySlug(
            { orgId },
            teamSlug,
          )(builder.team)
            .whereExists("teamMembers", isTeamAdminOrOwner({ memberId }))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot remove a member from a public team" }),
        );
      }

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", removedMemberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.role === "owner") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot remove the team owner" }),
        );
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        role: "member",
        updatedAt: Date.now(),
      });
    }),
  ),
  leave: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.leave.client")(function* ({ args: { teamId }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot leave a public team" }),
        );
      }

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", teamId)
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.role === "owner") {
        // Find successor: prefer oldest admin, then oldest member
        const otherMembers = yield* tx.run(
          builder.teamMember
            .where("teamId", "=", teamId)
            .where("disabled", "=", false)
            .where("memberId", "!=", memberId)
            .orderBy("createdAt", "asc"),
        );

        if (otherMembers.length === 0) {
          // Sole member — delete the team
          yield* tx.mutate.team.delete({ id: teamId });
          return;
        }

        const successor = otherMembers.find((m) => m.role === "admin") ?? otherMembers[0];

        yield* tx.mutate.teamMember.update({
          id: successor.id,
          role: "owner",
          updatedAt: Date.now(),
        });
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        subscribed: false,
        role: "member",
        updatedAt: Date.now(),
      });
    }),
  ),
  updateRole: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      role: Schema.Literal("member", "admin", "owner"),
    }),
    Effect.fn("teamMember.updateRole.client")(function* ({
      args: { teamSlug, memberId: updatedMemberId, role },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          bySlug(
            { orgId },
            teamSlug,
          )(builder.team)
            .whereExists("teamMembers", isTeamAdminOrOwner({ memberId }))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", updatedMemberId)
            .where("disabled", "=", false)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId === memberId) {
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot change your own role" }),
        );
      }

      if (role === "owner") {
        // Only the current Owner can transfer ownership
        const callerMember = yield* tx
          .run(
            builder.teamMember
              .where("teamId", "=", team.id)
              .where("memberId", "=", memberId)
              .where("role", "=", "owner")
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable));

        yield* tx.mutate.teamMember.update({
          id: teamMember.id,
          role: "owner",
          updatedAt: Date.now(),
        });

        yield* tx.mutate.teamMember.update({
          id: callerMember.id,
          role: "admin",
          updatedAt: Date.now(),
        });

        return;
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        role,
        updatedAt: Date.now(),
      });
    }),
  ),
  subscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.subscribe.client")(function* ({
      args: { teamSlug, memberId: subscribedMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", subscribedMemberId)
            .where("disabled", "=", false)
            .whereExists("team", (q) => q.where("slug", "=", teamSlug).where("orgId", "=", orgId))
            .whereExists("member", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        subscribed: true,
        updatedAt: Date.now(),
      });
    }),
  ),
  unsubscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.unsubscribe.client")(function* ({
      args: { teamSlug, memberId: unsubscribedMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", unsubscribedMemberId)
            .where("disabled", "=", false)
            .whereExists("team", (q) => q.where("slug", "=", teamSlug).where("orgId", "=", orgId))
            .whereExists("member", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        subscribed: false,
        updatedAt: Date.now(),
      });
    }),
  ),
};
