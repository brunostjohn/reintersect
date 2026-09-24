import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { FetchHttpClient } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  importWindowAllowed,
  importWindowForPlan,
  integrationToolkitSlug,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  asGranolaAdapterFailure,
  GranolaClient,
  readWorkspaceIntegrationById,
  unlinkComposioAccount,
} from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  DisconnectWorkspaceIntegrationArgsSchema,
  ImportWindowNotAllowedError,
  LinkCircleConnectorArgsSchema,
  LinkWorkspaceConnectorArgsSchema,
  SetConnectorCommentBackArgsSchema,
  SetConnectorHistoryDaysArgsSchema,
  UnlinkCircleConnectorArgsSchema,
  UnlinkWorkspaceConnectorArgsSchema,
  workspaceIntegrationsClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Layer, Match, Option, Redacted } from "effect";
import { scheduleConnectorImport } from "#connectorImportSync";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/subscription";
import { defineServerEffectMutator } from "#zero/effect/server";

const granolaWebhookOf = Effect.fn("workspaceIntegrations.disconnect.server.granolaWebhook")(
  function* (integrationId: string) {
    const integration = yield* readWorkspaceIntegrationById(integrationId);

    return Option.flatMap(
      Option.flatMapNullable(integration, (row) => row.granolaProviderSpecifics),
      (granola) =>
        Option.map(Option.fromNullable(granola.webhookId), (webhookId) => ({
          apiKey: Redacted.make(granola.accessToken),
          webhookId,
        })),
    );
  },
);

interface AllowedWindowOptions {
  readonly historyDays: number;
  readonly orgId: string;
  readonly provider: IntegrationProviderValue;
}

const requireAllowedWindow = Effect.fn("workspaceIntegrations.requireAllowedWindow")(function* ({
  historyDays,
  orgId,
  provider,
}: AllowedWindowOptions) {
  const tx = yield* TransactionService;

  const billable = yield* tx.run(
    builder.subscription
      .where("referenceId", "=", orgId)
      .where(({ cmp }) => cmp("status", "IN", [...BILLABLE_SUBSCRIPTION_STATUSES])),
  );
  const paid = !Array.isEmptyReadonlyArray(billable);

  yield* Effect.fail(
    new ImportWindowNotAllowedError({
      provider,
      historyDays,
      allowed: importWindowForPlan(paid),
    }),
  ).pipe(Effect.when(() => !importWindowAllowed({ days: historyDays, paid })));
});

interface ConnectorImportTarget {
  readonly externalId: string;
  readonly organizationId: string;
  readonly provider: IntegrationProviderValue;
  readonly teamId: string | null;
}

const connectorImportsFor = ({
  externalId,
  organizationId,
  provider,
  teamId,
}: ConnectorImportTarget) => {
  const scoped = builder.connectorImport
    .where("organizationId", "=", organizationId)
    .where("provider", "=", provider)
    .where("externalId", "=", externalId);

  return teamId === null ? scoped.where("teamId", "IS", null) : scoped.where("teamId", "=", teamId);
};

interface StartConnectorImportOptions extends ConnectorImportTarget {
  readonly historyDays: number;
}

const startConnectorImport = Effect.fn("workspaceIntegrations.startConnectorImport")(function* ({
  externalId,
  historyDays,
  organizationId,
  provider,
  teamId,
}: StartConnectorImportOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const sinceAt = now - Duration.toMillis(Duration.days(historyDays));
  const covering = yield* tx.run(
    connectorImportsFor({ externalId, organizationId, provider, teamId })
      .where(({ cmp, or }) => or(cmp("status", "=", "pending"), cmp("status", "=", "running")))
      .where("sinceAt", "<=", sinceAt),
  );

  if (!Array.isEmptyReadonlyArray(covering)) return false;

  const importId = createId();

  yield* tx.mutate.connectorImport.insert({
    id: importId,
    organizationId,
    provider,
    externalId,
    teamId: teamId ?? undefined,
    sinceAt,
    status: "pending",
    imported: 0,
    runId: createId(),
    createdAt: now,
    updatedAt: now,
  });
  yield* defer(scheduleConnectorImport(importId));

  return true;
});

export const workspaceIntegrationsServerMutators = {
  disconnect: defineServerEffectMutator(
    DisconnectWorkspaceIntegrationArgsSchema,
    Effect.fn("workspaceIntegrations.disconnect.server")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const integration = yield* tx
        .run(
          builder.workspaceIntegration
            .where("organizationId", "=", ctx.orgId)
            .where("provider", "=", provider)
            .whereExists("organization", (organization) =>
              organization.whereExists("members", (member) =>
                member
                  .where("id", "=", ctx.memberId)
                  .where("deactivated", "=", false)
                  .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin"))),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const granolaWebhook = yield* Match.value(provider).pipe(
        Match.when("Granola", () => granolaWebhookOf(integration.id)),
        Match.orElse(() => Effect.succeedNone),
      );

      yield* workspaceIntegrationsClientMutators.disconnect.effect({ args: { provider }, ctx });

      yield* Effect.transposeMapOption(granolaWebhook, (webhook) =>
        defer(
          GranolaClient.pipe(
            Effect.flatMap((granola) =>
              granola.deleteWebhookEndpoint({
                apiKey: webhook.apiKey,
                webhookEndpointId: webhook.webhookId,
              }),
            ),
            asGranolaAdapterFailure,
            Effect.provide(GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer))),
            logAndIgnoreFailure({
              label: "workspaceIntegrations.disconnect.server.deleteGranolaWebhook",
            }),
          ),
        ),
      );

      yield* Effect.transposeMapOption(
        Option.fromNullable(integration.composioConnectedAccountId),
        (composioConnectedAccountId) =>
          defer(
            unlinkComposioAccount(composioConnectedAccountId).pipe(
              logAndIgnoreFailure({
                label: "workspaceIntegrations.disconnect.server.unlinkComposioAccount",
              }),
            ),
          ),
      );

      yield* defer(
        session.capture("connection_removed", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "workspace",
        }),
      );
    }),
  ),
  linkCircle: defineServerEffectMutator(
    LinkCircleConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.linkCircle.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      const session = analytics.sessionFromCtx(ctx);
      const existing = yield* tx.run(
        builder.workspaceIntegrationCircleLink
          .where("organizationId", "=", ctx.orgId)
          .where("provider", "=", args.provider)
          .where("teamId", "=", args.teamId)
          .where("externalId", "=", args.externalId),
      );
      const historyWindow = Option.fromNullable(args.historyDays).pipe(
        Option.filter(() => Array.isEmptyReadonlyArray(existing)),
      );

      yield* Effect.transposeMapOption(Option.fromNullable(args.historyDays), (historyDays) =>
        requireAllowedWindow({ historyDays, orgId: ctx.orgId, provider: args.provider }),
      );
      yield* workspaceIntegrationsClientMutators.linkCircle.effect({ args, ctx });

      yield* Effect.transposeMapOption(historyWindow, (historyDays) =>
        startConnectorImport({
          externalId: args.externalId,
          historyDays,
          organizationId: ctx.orgId,
          provider: args.provider,
          teamId: args.teamId,
        }),
      );

      yield* defer(
        session.capture("circle_connector_linked", {
          target_circle_id: args.teamId,
          provider: integrationToolkitSlug(args.provider),
          external_id: args.externalId,
          linked: true,
          history_days: args.historyDays ?? undefined,
        }),
      );
    }),
  ),
  linkWorkspace: defineServerEffectMutator(
    LinkWorkspaceConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.linkWorkspace.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      const session = analytics.sessionFromCtx(ctx);
      const existing = yield* tx.run(
        builder.workspaceIntegrationWorkspaceLink
          .where("organizationId", "=", ctx.orgId)
          .where("provider", "=", args.provider)
          .where("externalId", "=", args.externalId),
      );
      const historyWindow = Option.fromNullable(args.historyDays).pipe(
        Option.filter(() => Array.isEmptyReadonlyArray(existing)),
      );

      yield* Effect.transposeMapOption(Option.fromNullable(args.historyDays), (historyDays) =>
        requireAllowedWindow({ historyDays, orgId: ctx.orgId, provider: args.provider }),
      );
      yield* workspaceIntegrationsClientMutators.linkWorkspace.effect({ args, ctx });

      yield* Effect.transposeMapOption(historyWindow, (historyDays) =>
        startConnectorImport({
          externalId: args.externalId,
          historyDays,
          organizationId: ctx.orgId,
          provider: args.provider,
          teamId: null,
        }),
      );

      yield* defer(
        session.capture("workspace_connector_linked", {
          provider: integrationToolkitSlug(args.provider),
          external_id: args.externalId,
          linked: true,
          history_days: args.historyDays ?? undefined,
        }),
      );
    }),
  ),
  setCommentBack: defineServerEffectMutator(
    SetConnectorCommentBackArgsSchema,
    Effect.fn("workspaceIntegrations.setCommentBack.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* workspaceIntegrationsClientMutators.setCommentBack.effect({ args, ctx });

      yield* defer(
        session.capture("connector_comment_back_set", {
          provider: integrationToolkitSlug(args.provider),
          external_id: args.externalId,
          scope: args.teamId === null ? "workspace" : "circle",
          enabled: args.commentBack,
        }),
      );
    }),
  ),
  setHistoryDays: defineServerEffectMutator(
    SetConnectorHistoryDaysArgsSchema,
    Effect.fn("workspaceIntegrations.setHistoryDays.server")(function* ({
      args: { externalId, historyDays, provider, teamId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(
        ctx,
        teamId === null ? undefined : { circleId: teamId },
      );

      yield* requireAllowedWindow({ historyDays, orgId: ctx.orgId, provider });

      const links = yield* workspaceIntegrationsClientMutators.setHistoryDays.effect({
        args: { externalId, historyDays, provider, teamId },
        ctx,
      });
      const started = yield* Effect.forEach(links, (link) =>
        startConnectorImport({
          externalId: link.externalId,
          historyDays,
          organizationId: ctx.orgId,
          provider,
          teamId: link.teamId,
        }),
      );

      yield* defer(
        session.capture("integration_history_changed", {
          provider: integrationToolkitSlug(provider),
          scope: externalId === null ? "default" : "link",
          days: historyDays,
          links: links.length,
          reimport: Array.some(started, (queued) => queued),
        }),
      );
    }),
  ),
  unlinkCircle: defineServerEffectMutator(
    UnlinkCircleConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.unlinkCircle.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* workspaceIntegrationsClientMutators.unlinkCircle.effect({ args, ctx });

      yield* defer(
        session.capture("circle_connector_linked", {
          target_circle_id: args.teamId,
          provider: integrationToolkitSlug(args.provider),
          external_id: args.externalId,
          linked: false,
        }),
      );
    }),
  ),
  unlinkWorkspace: defineServerEffectMutator(
    UnlinkWorkspaceConnectorArgsSchema,
    Effect.fn("workspaceIntegrations.unlinkWorkspace.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* workspaceIntegrationsClientMutators.unlinkWorkspace.effect({ args, ctx });

      yield* defer(
        session.capture("workspace_connector_linked", {
          provider: integrationToolkitSlug(args.provider),
          external_id: args.externalId,
          linked: false,
        }),
      );
    }),
  ),
};
