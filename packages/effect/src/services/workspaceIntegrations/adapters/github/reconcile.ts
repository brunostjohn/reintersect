import type { WorkspaceIntegration } from "@reintersect/database";
import type { InstallationEventAction } from "#schema/integrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { GithubInstallationEventSchema } from "#schema/integrations";
import { Composio } from "#services/composio/index";
import { dbFailure } from "#services/integrations/failures";
import { reconcileMergedPullRequest } from "#services/workspaceIntegrations/adapters/github/pullRequestMerged";
import { workspaceSpecificsPatch } from "#services/workspaceIntegrations/specificsWrite";
import {
  NOTHING_RECONCILED,
  revokeWorkspaceIntegration,
} from "#services/workspaceIntegrations/webhookReconcile";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const decodeInstallationEvent = Schema.decodeUnknownOption(GithubInstallationEventSchema);

type InstallationTarget = Pick<
  WorkspaceIntegration,
  "id" | "status" | "composioConnectedAccountId"
>;

const suspendInstallation = Effect.fn("workspaceIntegrations.github.reconcile.suspend")(function* (
  integration: InstallationTarget,
) {
  const db = yield* PrismaService;
  const composio = yield* Composio;

  const now = yield* Clock.currentTimeMillis;

  yield* db.workspaceIntegration
    .update({
      where: { id: integration.id },
      data: {
        status: "Suspended",
        ...workspaceSpecificsPatch("Github", { suspendedAt: new Date(now) }),
      },
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.transposeMapOption(
    Option.fromNullable(integration.composioConnectedAccountId),
    (id) =>
      composio.connectedAccounts
        .disable(id)
        .pipe(logAndIgnoreFailure({ label: "workspaceIntegrations.github.reconcile.disable" })),
  );
});

const unsuspendInstallation = Effect.fn("workspaceIntegrations.github.reconcile.unsuspend")(
  function* (integration: InstallationTarget) {
    const db = yield* PrismaService;
    const composio = yield* Composio;

    yield* db.workspaceIntegration
      .update({
        where: { id: integration.id },
        data: {
          status: "Active",
          ...workspaceSpecificsPatch("Github", { suspendedAt: null }),
        },
      })
      .pipe(Effect.mapError(dbFailure));

    yield* Effect.transposeMapOption(
      Option.fromNullable(integration.composioConnectedAccountId),
      (id) =>
        composio.connectedAccounts
          .enable(id)
          .pipe(logAndIgnoreFailure({ label: "workspaceIntegrations.github.reconcile.enable" })),
    );
  },
);

interface InstallationEventOptions {
  readonly installationId: string;
  readonly action: InstallationEventAction;
}

const reconcileInstallationEvent = Effect.fn(
  "workspaceIntegrations.github.reconcile.installationEvent",
)(function* ({ installationId, action }: InstallationEventOptions) {
  const db = yield* PrismaService;

  const integrations = yield* db.workspaceIntegration
    .findMany({
      where: { provider: "Github", githubProviderSpecifics: { installationId } },
      select: { id: true, status: true, composioConnectedAccountId: true },
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.forEach(
    integrations,
    (integration) =>
      Match.value(action).pipe(
        Match.when("deleted", () => revokeWorkspaceIntegration(integration, "Github")),
        Match.when("suspend", () => suspendInstallation(integration)),
        Match.when("unsuspend", () =>
          Effect.when(unsuspendInstallation(integration), () => integration.status === "Suspended"),
        ),
        Match.exhaustive,
      ),
    { discard: true },
  );

  return { reconciled: integrations.length };
});

export interface GithubWebhookOptions {
  readonly event: string | null;
  readonly payload: unknown;
}

export const reconcileGithubWebhook = Effect.fn("workspaceIntegrations.github.reconcileWebhook")(
  function* ({ event, payload }: GithubWebhookOptions) {
    if (event === "pull_request") return yield* reconcileMergedPullRequest(payload);

    if (event !== "installation") return NOTHING_RECONCILED;

    return yield* Option.match(decodeInstallationEvent(payload), {
      onNone: () =>
        Effect.logInfo("Ignoring an unhandled GitHub installation webhook action").pipe(
          Effect.as(NOTHING_RECONCILED),
        ),
      onSome: ({ action, installation }) =>
        reconcileInstallationEvent({ installationId: String(installation.id), action }),
    });
  },
);
