import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, Order, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { hasName } from "#helpers/user";
import { lockMemberRow, lockTeamRow } from "#mutations/locking";

export const orgClientMutators = {
  update: defineEffectMutator(
    Schema.Struct({
      name: Schema.String,
    }),
    Effect.fn("org.update.client")(function* ({ args: { name }, ctx: { memberId, orgId } }) {
      const tx = yield* TransactionService;

      const trimmedName = name.trim();

      yield* tx
        .run(
          builder.organization
            .where("id", "=", orgId)
            .whereExists("members", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
                .whereExists("user", hasName),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.organization.update({
        id: orgId,
        name: trimmedName,
        updatedAt: Date.now(),
      });
    }),
  ),
  removeMember: defineEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
    }),
    Effect.fn("org.removeMember.client")(function* ({
      args: { memberId: removedMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      if (removedMemberId === memberId) {
        return yield* new NoActionsOnYourselfException({ message: "Cannot remove yourself" });
      }

      const removalQuery = builder.organization
        .where("id", "=", orgId)
        .whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
            .whereExists("user", hasName)
            .where("id", "!=", removedMemberId),
        )
        .whereExists("members", (q) =>
          q
            .where("id", "=", removedMemberId)
            .where("deactivated", "=", false)
            .whereExists("user", hasName),
        )
        .one();

      yield* tx.run(removalQuery).pipe(Effect.andThen(Option.fromNullable));

      const initialTeamMemberships = yield* tx.run(
        builder.teamMember.where("memberId", "=", removedMemberId).where("disabled", "=", false),
      );
      const teamIds = pipe(
        initialTeamMemberships,
        Array.map(({ teamId }) => teamId),
        Array.dedupe,
        Array.sort(Order.string),
      );

      yield* lockMemberRow(removedMemberId);
      yield* Effect.forEach(teamIds, lockTeamRow, { discard: true });

      const teamMemberships = yield* tx.run(
        builder.teamMember.where("memberId", "=", removedMemberId).where("disabled", "=", false),
      );
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.forEach(
        teamMemberships,
        (teamMembership) =>
          Effect.gen(function* () {
            if (teamMembership.role === "owner") return;

            yield* tx.mutate.teamMember.update({
              id: teamMembership.id,
              disabled: true,
              role: "member",
              updatedAt: now,
            });
          }),
        { discard: true },
      );
      yield* tx.mutate.member.update({ id: removedMemberId, deactivated: true, role: "member" });
    }),
  ),
  setMemberRole: defineEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("org.setMemberRole.client")(function* ({
      args: { memberId: updatedMemberId, role },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      if (updatedMemberId === memberId) {
        return yield* new NoActionsOnYourselfException({ message: "Cannot change your own role" });
      }

      if (role !== "admin" && role !== "member") {
        return yield* new InvalidArgumentException({
          message: "Invalid role",
          argumentName: "role",
        });
      }

      yield* tx
        .run(
          builder.organization
            .where("id", "=", orgId)
            .whereExists("members", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin"))),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const updatedMember = yield* tx
        .run(
          builder.member
            .where("id", "=", updatedMemberId)
            .where("organizationId", "=", orgId)
            .where("deactivated", "=", false)
            .whereExists("user", hasName)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (updatedMember.role === "owner") {
        return yield* new NotAllowedException({ message: "Cannot demote the workspace owner" });
      }

      yield* tx.mutate.member.update({
        id: updatedMemberId,
        role,
      });
    }),
  ),
};
