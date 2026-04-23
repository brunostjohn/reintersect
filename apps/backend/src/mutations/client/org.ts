import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { InvalidArgumentException, NoActionsOnYourselfException } from "@/zero/effect/errors";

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
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                ),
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
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot remove yourself" }),
        );
      }

      yield* tx
        .run(
          builder.organization
            .where("id", "=", orgId)
            .whereExists("members", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                )
                .where("id", "!=", removedMemberId),
            )
            .whereExists("members", (q) =>
              q
                .where("id", "=", removedMemberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
                ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.member.update({
        id: removedMemberId,
        deactivated: true,
        role: "member",
      });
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
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot change your own role" }),
        );
      }

      if (role !== "admin" && role !== "member") {
        return yield* Effect.fail(
          new InvalidArgumentException({ message: "Invalid role", argumentName: "role" }),
        );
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

      yield* tx
        .run(
          builder.member
            .where("id", "=", updatedMemberId)
            .where("organizationId", "=", orgId)
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.member.update({
        id: updatedMemberId,
        role,
      });
    }),
  ),
};
