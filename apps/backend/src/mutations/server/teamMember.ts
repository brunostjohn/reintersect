import { defineServerEffectMutator } from "@/zero/effect/server";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effectUtils";
import { TransactionService } from "@/zero/effect/txnService";
import { PosthogService } from "@/services";
import { builder } from "@/zero";
import { teamMemberClientMutators } from "@/mutations/client";

export const teamMemberServerMutators = {
  add: defineServerEffectMutator(
    type({
      teamSlug: "string",
      memberId: "string",
      id: "string",
    }),
    Effect.fn("teamMember.add.server")(function* ({ args: { teamSlug, memberId, id }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* Effect.log(
        { teamSlug, memberId, id, addedBy: ctx.memberId, orgId: ctx.orgId },
        "Adding team member",
      );

      yield* assertCuid(id);

      yield* teamMemberClientMutators.add.effect({ args: { teamSlug, memberId, id }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_added",
          properties: {
            teamSlug,
            memberId,
            teamId: (yield* team)?.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
  remove: defineServerEffectMutator(
    type({
      teamSlug: "string",
      memberId: "string",
    }),
    Effect.fn("teamMember.remove.server")(function* ({ args: { teamSlug, memberId }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* Effect.log(
        { teamSlug, memberId, removedBy: ctx.memberId, orgId: ctx.orgId },
        "Removing team member",
      );

      yield* assertCuid(memberId);

      yield* teamMemberClientMutators.remove.effect({ args: { teamSlug, memberId }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_removed",
          properties: {
            teamSlug,
            memberId,
            teamId: (yield* team)?.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
  updateRole: defineServerEffectMutator(
    type({
      teamSlug: "string",
      memberId: "string",
      role: "string",
    }),
    Effect.fn("teamMember.updateRole.server")(function* ({
      args: { teamSlug, memberId, role },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* Effect.log(
        { teamSlug, memberId, role, updatedBy: ctx.memberId, orgId: ctx.orgId },
        "Updating team member role",
      );

      yield* assertCuid(memberId);

      yield* teamMemberClientMutators.updateRole.effect({
        args: { teamSlug, memberId, role },
        ctx,
      });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_role_updated",
          properties: {
            teamSlug,
            memberId,
            role,
            teamId: (yield* team)?.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
};
