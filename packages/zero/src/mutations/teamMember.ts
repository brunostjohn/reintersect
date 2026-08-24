import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { hasName } from "#helpers/user";
import { maxActivityId } from "#mutations/activity";
import { findLockedAccessibleTeamBySlug } from "#mutations/lockedEntities";
import { lockTeamMemberRow, lockTeamRow } from "#mutations/locking";
import { findTeamOwnershipSuccessor } from "#mutations/teamOwnership";

interface AssertActiveOrganizationMemberOptions {
  memberId: string;
  orgId: string;
}

const assertActiveOrganizationMember = Effect.fn("teamMember.assertActiveOrganizationMember")(
  function* ({ memberId, orgId }: AssertActiveOrganizationMemberOptions) {
    const tx = yield* TransactionService;

    yield* tx
      .run(
        builder.member
          .where("id", "=", memberId)
          .where("organizationId", "=", orgId)
          .where("deactivated", "=", false)
          .one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.asVoid,
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        ),
      );
  },
);

export const teamMemberClientMutators = {
  add: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.add.client")(function* ({
      args: { teamSlug, memberId: addedMemberId, id, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot add a member to a public team" });
      }

      yield* assertActiveOrganizationMember({ memberId: addedMemberId, orgId: ctx.orgId });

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
            subscribed: true,
            lastSeenActivityId: team.latestActivityId,
            updatedAt: createdAt,
          });
          return;
        }
        // Member exists and is not disabled
        return yield* new AlreadyExistsException({
          message: "Member already in team",
          entityName: "teamMember",
        });
      }

      yield* tx.mutate.teamMember.insert({
        id,
        teamId: team.id,
        memberId: addedMemberId,
        role: "member",
        createdAt,
        updatedAt: createdAt,
        disabled: false,
        subscribed: true,
        lastSeenActivityId: team.latestActivityId,
      });
    }),
  ),
  batchAdd: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
      members: Schema.Array(
        Schema.Struct({
          id: Cuid2Schema,
          memberId: Schema.String,
          role: Schema.Literal("admin", "member"),
        }),
      ),
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.batchAdd.client")(function* ({
      args: { slug, members, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug: slug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot add members to a public team" });
      }

      yield* Effect.forEach(
        members,
        ({ memberId }) => assertActiveOrganizationMember({ memberId, orgId: ctx.orgId }),
        { discard: true },
      );

      const existingMembers = yield* tx.run(builder.teamMember.where("teamId", "=", team.id));

      for (const entry of members) {
        const existing = existingMembers.find((m) => m.memberId === entry.memberId);

        if (existing) {
          if (existing.disabled) {
            yield* tx.mutate.teamMember.update({
              id: existing.id,
              disabled: false,
              role: entry.role,
              subscribed: true,
              lastSeenActivityId: team.latestActivityId,
              updatedAt: createdAt,
            });
          }
          continue;
        }

        yield* tx.mutate.teamMember.insert({
          id: entry.id,
          teamId: team.id,
          memberId: entry.memberId,
          role: entry.role,
          createdAt,
          updatedAt: createdAt,
          disabled: false,
          subscribed: true,
          lastSeenActivityId: team.latestActivityId,
        });
      }
    }),
  ),
  markActivitySeen: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("teamMember.markActivitySeen.client")(function* ({
      args: { teamId, throughActivityId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const teamMemberQuery = isActiveTeamMemberBySession(ctx)(builder.teamMember)
        .where("teamId", "=", teamId)
        .one();
      const candidate = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamMemberRow(candidate.id);

      const teamMember = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));
      const team = yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.latestActivityId === null) return;

      const observedActivityId =
        throughActivityId > team.latestActivityId ? team.latestActivityId : throughActivityId;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        lastSeenActivityId: maxActivityId(teamMember.lastSeenActivityId, observedActivityId),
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
      ctx,
    }) {
      const tx = yield* TransactionService;

      if (removedMemberId === ctx.memberId) {
        return yield* new NoActionsOnYourselfException({
          message: "Cannot remove yourself from team",
        });
      }

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({
          message: "Cannot remove a member from a public team",
        });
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
        return yield* new NotAllowedException({ message: "Cannot remove the team owner" });
      }

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        role: "member",
        subscribed: false,
        updatedAt: now,
      });
    }),
  ),
  leave: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.leave.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;

      const teamQuery = builder.team
        .where("id", "=", teamId)
        .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
        .one();
      const candidate = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamRow(candidate.id);

      const team = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot leave a public team" });
      }

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const now = yield* Clock.currentTimeMillis;

      if (teamMember.role === "owner") {
        const successor = yield* findTeamOwnershipSuccessor({
          departingMemberId: ctx.memberId,
          teamId,
        });

        if (Option.isNone(successor)) {
          yield* tx.mutate.team.delete({ id: teamId });
          return;
        }

        yield* tx.mutate.teamMember.update({
          id: successor.value.id,
          role: "owner",
          updatedAt: now,
        });
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        role: "member",
        subscribed: false,
        updatedAt: now,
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
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: role === "owner" ? "owner" : "admin",
      });

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", updatedMemberId)
            .where("disabled", "=", false)
            .whereExists("member", (query) => query.where("deactivated", "=", false))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId === ctx.memberId) {
        return yield* new NoActionsOnYourselfException({ message: "Cannot change your own role" });
      }
      if (teamMember.role === "owner" && role !== "owner") {
        return yield* new NotAllowedException({ message: "Cannot demote the team owner" });
      }

      const now = yield* Clock.currentTimeMillis;

      if (role === "owner") {
        const callerMember = yield* tx
          .run(
            isActiveTeamMemberBySession(ctx)(builder.teamMember)
              .where("teamId", "=", team.id)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable));

        yield* tx.mutate.teamMember.update({
          id: teamMember.id,
          role: "owner",
          updatedAt: now,
        });

        yield* tx.mutate.teamMember.update({
          id: callerMember.id,
          role: "admin",
          updatedAt: now,
        });

        return;
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        role,
        updatedAt: now,
      });
    }),
  ),
  subscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    Effect.fn("teamMember.subscribe.client")(function* ({
      args: { teamSlug },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .whereExists("team", (q) => q.where("slug", "=", teamSlug).where("orgId", "=", orgId))
            .whereExists("member", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .whereExists("user", hasName),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        subscribed: true,
        updatedAt: now,
      });
    }),
  ),
  unsubscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    Effect.fn("teamMember.unsubscribe.client")(function* ({
      args: { teamSlug },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .whereExists("team", (q) => q.where("slug", "=", teamSlug).where("orgId", "=", orgId))
            .whereExists("member", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .whereExists("user", hasName),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        subscribed: false,
        updatedAt: now,
      });
    }),
  ),
};
