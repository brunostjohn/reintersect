import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "@/zero/effect/errors";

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
          builder.team
            .where("slug", "=", teamSlug)
            .where("orgId", "=", orgId)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin"))),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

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
            role: "Member",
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
        role: "Member",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        disabled: false,
        subscribed: false,
      });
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
          builder.team
            .where("slug", "=", teamSlug)
            .where("orgId", "=", orgId)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin"))),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", removedMemberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.role === "Owner") {
        return yield* Effect.fail(
          new NotAllowedException({ message: "Cannot remove the team owner" }),
        );
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        updatedAt: Date.now(),
      });
    }),
  ),
  updateRole: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("teamMember.updateRole.client")(function* ({
      args: { teamSlug, memberId: updatedMemberId, role },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .where("slug", "=", teamSlug)
            .where("orgId", "=", orgId)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin"))),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", updatedMemberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId === memberId) {
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot change your own role" }),
        );
      }

      if (role !== "Member" && role !== "Admin") {
        return yield* Effect.fail(
          new InvalidArgumentException({
            message: "Invalid role. Only Member or Admin roles can be set",
            argumentName: "role",
          }),
        );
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
