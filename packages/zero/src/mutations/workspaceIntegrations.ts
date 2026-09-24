import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ConnectorHistoryDaysSchema,
  Cuid2Schema,
  IntegrationProviderSchema,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isAdminOrOwner } from "#helpers/index";

export const DisconnectWorkspaceIntegrationArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
});

const ExternalIdSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200));

const ExternalNameSchema = Schema.NullOr(Schema.String.pipe(Schema.maxLength(200)));

const HistoryDaysArgSchema = Schema.optionalWith(Schema.NullOr(ConnectorHistoryDaysSchema), {
  default: () => null,
});

export class ImportWindowNotAllowedError extends Schema.TaggedError<ImportWindowNotAllowedError>()(
  "ImportWindowNotAllowedError",
  {
    provider: IntegrationProviderSchema,
    historyDays: Schema.Number,
    allowed: Schema.Array(ConnectorHistoryDaysSchema),
  },
) {}

export const LinkCircleConnectorArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  provider: IntegrationProviderSchema,
  teamId: Cuid2Schema,
  externalId: ExternalIdSchema,
  externalName: ExternalNameSchema,
  historyDays: HistoryDaysArgSchema,
});

export const UnlinkCircleConnectorArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
  teamId: Cuid2Schema,
  externalId: ExternalIdSchema,
});

export const LinkWorkspaceConnectorArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  provider: IntegrationProviderSchema,
  externalId: ExternalIdSchema,
  externalName: ExternalNameSchema,
  historyDays: HistoryDaysArgSchema,
});

export const UnlinkWorkspaceConnectorArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
  externalId: ExternalIdSchema,
});

export const SetConnectorCommentBackArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
  externalId: ExternalIdSchema,
  teamId: Schema.NullOr(Cuid2Schema),
  commentBack: Schema.Boolean,
});

export const SetConnectorHistoryDaysArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
  externalId: Schema.NullOr(ExternalIdSchema),
  teamId: Schema.NullOr(Cuid2Schema),
  historyDays: ConnectorHistoryDaysSchema,
});

export interface ReimportedConnectorLink {
  readonly externalId: string;
  readonly teamId: string | null;
}

const requireAdministeredCircle = Effect.fn("workspaceIntegrations.requireAdministeredCircle")(
  function* (ctx: SessionCtx, teamId: string) {
    const tx = yield* TransactionService;

    return yield* tx
      .run(
        builder.team
          .where("id", "=", teamId)
          .where("orgId", "=", ctx.orgId)
          .whereExists("org", (org) => org.whereExists("members", isAdminOrOwner(ctx)))
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
  },
);

const requireWorkspaceAdmin = Effect.fn("workspaceIntegrations.requireWorkspaceAdmin")(function* (
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.organization
        .where("id", "=", ctx.orgId)
        .whereExists("members", isAdminOrOwner(ctx))
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
});

interface ScopedLinkRef {
  readonly provider: IntegrationProviderValue;
  readonly externalId: string | null;
}

interface ScopedCircleLinkRef extends ScopedLinkRef {
  readonly teamId: string;
}

const scopedWorkspaceLinks = (ctx: SessionCtx, { provider, externalId }: ScopedLinkRef) => {
  const scoped = builder.workspaceIntegrationWorkspaceLink
    .where("organizationId", "=", ctx.orgId)
    .where("provider", "=", provider);

  return externalId === null ? scoped : scoped.where("externalId", "=", externalId);
};

const scopedCircleLinks = (
  ctx: SessionCtx,
  { provider, teamId, externalId }: ScopedCircleLinkRef,
) => {
  const scoped = builder.workspaceIntegrationCircleLink
    .where("organizationId", "=", ctx.orgId)
    .where("provider", "=", provider)
    .where("teamId", "=", teamId);

  return externalId === null ? scoped : scoped.where("externalId", "=", externalId);
};

export const workspaceIntegrationsClientMutators = {
  disconnect: defineEffectMutator(
    DisconnectWorkspaceIntegrationArgsSchema,
    Effect.fn("workspaceIntegrations.disconnect.client")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireWorkspaceAdmin(ctx);

      const integration = yield* tx
        .run(
          builder.workspaceIntegration
            .where("organizationId", "=", ctx.orgId)
            .where("provider", "=", provider)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.workspaceIntegration.delete({ id: integration.id });
    }),
  ),
  linkCircle: defineEffectMutator(
    LinkCircleConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.linkCircle.client")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;

      yield* requireAdministeredCircle(ctx, args.teamId);

      const existing = yield* tx.run(scopedCircleLinks(ctx, args));
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.workspaceIntegrationCircleLink
        .insert({
          id: args.id,
          organizationId: ctx.orgId,
          provider: args.provider,
          externalId: args.externalId,
          externalName: args.externalName ?? undefined,
          commentBack: true,
          historyDays: args.historyDays ?? undefined,
          teamId: args.teamId,
          createdAt: now,
          updatedAt: now,
        })
        .pipe(Effect.when(() => existing.length === 0));
    }),
  ),
  linkWorkspace: defineEffectMutator(
    LinkWorkspaceConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.linkWorkspace.client")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;

      yield* requireWorkspaceAdmin(ctx);

      const existing = yield* tx.run(scopedWorkspaceLinks(ctx, args));
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.workspaceIntegrationWorkspaceLink
        .insert({
          id: args.id,
          organizationId: ctx.orgId,
          provider: args.provider,
          externalId: args.externalId,
          externalName: args.externalName ?? undefined,
          commentBack: true,
          historyDays: args.historyDays ?? undefined,
          createdAt: now,
          updatedAt: now,
        })
        .pipe(Effect.when(() => existing.length === 0));
    }),
  ),
  setCommentBack: defineEffectMutator(
    SetConnectorCommentBackArgsSchema,
    Effect.fn("workspaceIntegrations.setCommentBack.client")(function* ({
      args: { commentBack, externalId, provider, teamId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;

      if (teamId === null) {
        yield* requireWorkspaceAdmin(ctx);

        const link = yield* tx
          .run(scopedWorkspaceLinks(ctx, { provider, externalId }).one())
          .pipe(Effect.andThen(Option.fromNullable));

        return yield* tx.mutate.workspaceIntegrationWorkspaceLink.update({
          id: link.id,
          commentBack,
          updatedAt: now,
        });
      }

      yield* requireAdministeredCircle(ctx, teamId);

      const link = yield* tx
        .run(scopedCircleLinks(ctx, { provider, teamId, externalId }).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.workspaceIntegrationCircleLink.update({
        id: link.id,
        commentBack,
        updatedAt: now,
      });
    }),
  ),
  setHistoryDays: defineEffectMutator(
    SetConnectorHistoryDaysArgsSchema,
    Effect.fn("workspaceIntegrations.setHistoryDays.client")(function* ({
      args: { externalId, historyDays, provider, teamId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;

      if (teamId === null) {
        yield* requireWorkspaceAdmin(ctx);

        const links = yield* tx.run(scopedWorkspaceLinks(ctx, { provider, externalId }));

        yield* Effect.forEach(
          links,
          (link) =>
            tx.mutate.workspaceIntegrationWorkspaceLink.update({
              id: link.id,
              historyDays,
              updatedAt: now,
            }),
          { discard: true },
        );

        return Array.map(
          links,
          (link): ReimportedConnectorLink => ({ externalId: link.externalId, teamId: null }),
        );
      }

      yield* requireAdministeredCircle(ctx, teamId);

      const links = yield* tx.run(scopedCircleLinks(ctx, { provider, teamId, externalId }));

      yield* Effect.forEach(
        links,
        (link) =>
          tx.mutate.workspaceIntegrationCircleLink.update({
            id: link.id,
            historyDays,
            updatedAt: now,
          }),
        { discard: true },
      );

      return Array.map(
        links,
        (link): ReimportedConnectorLink => ({ externalId: link.externalId, teamId }),
      );
    }),
  ),
  unlinkCircle: defineEffectMutator(
    UnlinkCircleConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.unlinkCircle.client")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;

      yield* requireAdministeredCircle(ctx, args.teamId);

      const linked = yield* tx.run(scopedCircleLinks(ctx, args));

      yield* Effect.forEach(
        linked,
        (link) => tx.mutate.workspaceIntegrationCircleLink.delete({ id: link.id }),
        { discard: true },
      );
    }),
  ),
  unlinkWorkspace: defineEffectMutator(
    UnlinkWorkspaceConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.unlinkWorkspace.client")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;

      yield* requireWorkspaceAdmin(ctx);

      const linked = yield* tx.run(scopedWorkspaceLinks(ctx, args));

      yield* Effect.forEach(
        linked,
        (link) => tx.mutate.workspaceIntegrationWorkspaceLink.delete({ id: link.id }),
        { discard: true },
      );
    }),
  ),
};
