import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Match, Option, Order, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { isAdminOrOwner } from "#helpers/member";
import { isUnconnectedCircle, publicWorkspaceCircle } from "#helpers/team";
import { hasName } from "#helpers/user";
import { lockMemberRow, lockTeamRow } from "#mutations/locking";

const WorkspaceCallSettingSchema = Schema.Literal("recap_emails", "consistency_checks");

export type WorkspaceCallSetting = typeof WorkspaceCallSettingSchema.Type;

export const SetWorkspaceCallSettingArgsSchema = Schema.Struct({
  setting: WorkspaceCallSettingSchema,
  enabled: Schema.Boolean,
});

export const SetAgentChatAutoShareArgsSchema = Schema.Struct({
  teamId: Schema.NullOr(Schema.String),
});

export const SetPublicLinksEnabledArgsSchema = Schema.Struct({ enabled: Schema.Boolean });

export const CircleAgentModelArgsSchema = Schema.Struct({
  provider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.NullOr(ReasoningEffort),
});

export const requireWorkspaceAdmin = Effect.fn("org.requireWorkspaceAdmin.client")(function* ({
  memberId,
  orgId,
}: SessionCtx) {
  const tx = yield* TransactionService;

  return yield* tx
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
});

const administeredOrganization = Effect.fn("org.administeredOrganization.client")(function* (
  ctx: SessionCtx,
  message: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.organization
        .where("id", "=", ctx.orgId)
        .whereExists("members", isAdminOrOwner(ctx), { scalar: true })
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new NotAllowedException({ message })),
      ),
    );
});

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

      const removedMember = yield* tx
        .run(
          builder.member
            .where("id", "=", removedMemberId)
            .where("organizationId", "=", orgId)
            .where("deactivated", "=", false)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (removedMember.role === "owner") {
        return yield* new NotAllowedException({ message: "Cannot remove the workspace owner" });
      }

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
  setCallSetting: defineEffectMutator(
    SetWorkspaceCallSettingArgsSchema,
    Effect.fn("org.setCallSetting.client")(function* ({ args: { setting, enabled }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const organization = yield* administeredOrganization(
        ctx,
        "Only workspace admins and owners can change call settings.",
      );
      const { current, columns } = Match.value(setting).pipe(
        Match.when("recap_emails", () => ({
          current: organization.callRecapEmailsToGuests,
          columns: { callRecapEmailsToGuests: enabled },
        })),
        Match.when("consistency_checks", () => ({
          current: organization.callConsistencyChecks,
          columns: { callConsistencyChecks: enabled },
        })),
        Match.exhaustive,
      );

      yield* tx.mutate.organization.update({ id: ctx.orgId, ...columns, updatedAt: now });

      return { changed: current !== enabled };
    }),
  ),
  setPublicLinksEnabled: defineEffectMutator(
    SetPublicLinksEnabledArgsSchema,
    Effect.fn("org.setPublicLinksEnabled.client")(function* ({ args: { enabled }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const organization = yield* administeredOrganization(
        ctx,
        "Only workspace admins and owners can change public link settings.",
      );

      yield* tx.mutate.organization.update({
        id: ctx.orgId,
        publicLinksEnabled: enabled,
        updatedAt: now,
      });

      return { changed: organization.publicLinksEnabled !== enabled };
    }),
  ),
  setCircleAgentModel: defineEffectMutator(
    CircleAgentModelArgsSchema,
    Effect.fn("org.setCircleAgentModel.client")(function* ({
      args: { provider, modelId, reasoningEffort },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireWorkspaceAdmin(ctx);

      yield* tx.mutate.circleAgentWorkspaceModel.upsert({
        organizationId: ctx.orgId,
        provider,
        modelId,
        reasoningEffort,
        updatedAt: now,
      });
    }),
  ),
  clearCircleAgentModel: defineEffectMutator(
    Schema.Struct({ provider: ModelProviderSchema }),
    Effect.fn("org.clearCircleAgentModel.client")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireWorkspaceAdmin(ctx);

      const existing = yield* tx.run(
        builder.circleAgentWorkspaceModel
          .where("organizationId", "=", ctx.orgId)
          .where("provider", "=", provider)
          .one(),
      );

      if (existing === undefined) return;

      yield* tx.mutate.circleAgentWorkspaceModel.delete({ organizationId: ctx.orgId, provider });
    }),
  ),
  setCircleAgentProvider: defineEffectMutator(
    Schema.Struct({ provider: Schema.NullOr(ModelProviderSchema) }),
    Effect.fn("org.setCircleAgentProvider.client")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireWorkspaceAdmin(ctx);

      yield* tx.mutate.organization.update({
        id: ctx.orgId,
        circleAgentProvider: provider,
        updatedAt: now,
      });
    }),
  ),
  setAgentChatAutoShare: defineEffectMutator(
    SetAgentChatAutoShareArgsSchema,
    Effect.fn("org.setAgentChatAutoShare.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const organization = yield* requireWorkspaceAdmin(ctx).pipe(
        Effect.catchTag(
          "NoSuchElementException",
          () =>
            new NotAllowedException({
              message: "Only workspace admins and owners can change agent chat sharing.",
            }),
        ),
      );

      yield* Option.fromNullable(teamId).pipe(
        Option.match({
          onNone: () => Effect.void,
          onSome: (id) =>
            tx
              .run(
                publicWorkspaceCircle(builder.team)
                  .where("id", "=", id)
                  .where("orgId", "=", ctx.orgId)
                  .one(),
              )
              .pipe(
                Effect.andThen((circle) =>
                  Option.fromNullable(circle).pipe(Option.filter(isUnconnectedCircle)),
                ),
                Effect.catchTag(
                  "NoSuchElementException",
                  () =>
                    new InvalidArgumentException({
                      message: "Agent chats can only be shared with a public circle.",
                      argumentName: "teamId",
                    }),
                ),
              ),
        }),
      );

      yield* tx.mutate.organization.update({
        id: ctx.orgId,
        agentChatAutoShareTeamId: teamId,
        updatedAt: now,
      });

      return { changed: organization.agentChatAutoShareTeamId !== teamId };
    }),
  ),
};
