import {
  AnalyticsService,
  asGranolaAdapterFailure,
  asGranolaConnectFailure,
  GRANOLA_FOLDERS_FRESH_FOR,
  GRANOLA_WEBHOOK_EVENTS,
  GRANOLA_WEBHOOK_SCOPES,
  GranolaClient,
  readGranolaFolders,
  readWorkspaceIntegration,
  upsertWorkspaceIntegration,
  writeGranolaFolders,
  writeGranolaState,
} from "@reintersect/effect/services";
import { backendUrl, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Redacted } from "effect";
import { IntegrationError, IntegrationNotConfiguredCause } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import {
  callbackReasonFor,
  mapIntegrationFailure,
  requireAdminOrOwner,
  toolkitSlugForProvider,
} from "./integrations.utils";

const GRANOLA_SLUG = toolkitSlugForProvider("Granola");

const workspaceFolders = (
  folders: ReadonlyArray<{ id: string; name: string; parent_folder_id: string | null }>,
) =>
  Array.map(folders, ({ id, name, parent_folder_id }) => ({
    id,
    name,
    parentFolderId: parent_folder_id,
  }));
const CONNECT_OPERATION = "connectGranolaWorkspace";
const LIST_FOLDERS_OPERATION = "listGranolaFolders";
const REGISTER_WEBHOOK_OPERATION = "registerGranolaWebhook";

interface ActiveGranolaIntegration {
  readonly integrationId: string;
  readonly apiKey: Redacted.Redacted<string>;
  readonly webhookId: string | null;
}

const activeGranolaIntegration = Effect.fn("integrations.granola.readActive")(function* (
  orgId: string,
  operation: string,
) {
  const integration = yield* readWorkspaceIntegration({ orgId, provider: "Granola" }).pipe(
    mapIntegrationFailure({ provider: "Granola", operation }),
  );

  const active = Option.flatMap(integration, (row) =>
    row.status === "Active"
      ? Option.map(
          Option.fromNullable(row.granolaProviderSpecifics),
          (specifics): ActiveGranolaIntegration => ({
            integrationId: row.id,
            apiKey: Redacted.make(specifics.accessToken),
            webhookId: specifics.webhookId,
          }),
        )
      : Option.none<ActiveGranolaIntegration>(),
  );

  return yield* Option.match(active, {
    onNone: () =>
      Effect.fail(
        new IntegrationError({
          message: "Connect Granola to the workspace before managing meeting notes",
          cause: new IntegrationNotConfiguredCause({ provider: "Granola" }),
        }),
      ),
    onSome: Effect.succeed,
  });
});

export const granolaIntegrationHandlers = {
  ConnectGranolaWorkspace: Effect.fn("integrations.connectGranolaWorkspace")(function* ({
    apiKey,
  }: {
    readonly apiKey: Redacted.Redacted<string>;
  }) {
    const { org, member, user } = yield* CurrentPaid;
    const analytics = yield* AnalyticsService;

    yield* requireAdminOrOwner(member);

    const session = analytics.sessionFromAuth({ user, member, org });

    yield* session.capture("connection_started", {
      toolkit_slug: GRANOLA_SLUG,
      scope: "workspace",
    });

    const granola = yield* GranolaClient;

    yield* granola.verifyApiKey(apiKey).pipe(
      asGranolaConnectFailure,
      Effect.tapError((failure) =>
        session.capture("connection_failed", {
          toolkit_slug: GRANOLA_SLUG,
          scope: "workspace",
          reason: callbackReasonFor(failure),
        }),
      ),
      mapIntegrationFailure({ provider: "Granola", operation: CONNECT_OPERATION }),
    );

    const existing = yield* readWorkspaceIntegration({ orgId: org.id, provider: "Granola" }).pipe(
      mapIntegrationFailure({ provider: "Granola", operation: CONNECT_OPERATION }),
    );

    const accessToken = Redacted.value(apiKey);
    const specifics = Option.match(
      Option.flatMapNullable(existing, (row) => row.granolaProviderSpecifics),
      {
        onNone: () => ({
          accessToken,
          webhookId: null,
          webhookSecret: null,
          lastDeliveryAt: null,
          pollCursorAt: null,
          revokedAt: null,
        }),
        onSome: (current) => ({ ...current, accessToken, revokedAt: null }),
      },
    );

    const connect = (accountExternalId: string | null) =>
      upsertWorkspaceIntegration({
        orgId: org.id,
        provider: "Granola",
        installedByMemberId: member.id,
        identity: { accountExternalId, accountLabel: "Granola" },
        specifics,
      }).pipe(mapIntegrationFailure({ provider: "Granola", operation: CONNECT_OPERATION }));

    const reconnected = Option.map(existing, (row) => row.id);
    const integration = yield* connect(Option.getOrNull(reconnected));

    yield* Effect.when(connect(integration.id), () => Option.isNone(reconnected));

    yield* session.capture("connection_created", {
      toolkit_slug: GRANOLA_SLUG,
      scope: "workspace",
    });

    return { integrationId: integration.id };
  }),

  ListGranolaFolders: Effect.fn("integrations.listGranolaFolders")(function* () {
    const { org, member } = yield* CurrentPaid;
    const granola = yield* GranolaClient;

    yield* requireAdminOrOwner(member);

    const { integrationId, apiKey } = yield* activeGranolaIntegration(
      org.id,
      LIST_FOLDERS_OPERATION,
    );

    const entry = yield* readGranolaFolders(integrationId).pipe(
      Effect.tapError((error) =>
        Effect.logWarning("Failed to read the cached Granola folders", error),
      ),
      Effect.orElseSucceed(() => Option.none()),
    );
    const now = yield* Clock.currentTimeMillis;

    const freshFolders = granola
      .listFolders(apiKey)
      .pipe(asGranolaAdapterFailure, Effect.map(workspaceFolders));
    const refresh = freshFolders.pipe(
      Effect.flatMap((fresh) => writeGranolaFolders(integrationId, fresh)),
      logAndIgnoreFailure({ label: "integrations.granola.refreshFolders" }),
    );

    return yield* Option.match(entry, {
      onNone: () =>
        freshFolders.pipe(
          mapIntegrationFailure({ provider: "Granola", operation: LIST_FOLDERS_OPERATION }),
          Effect.tap((fresh) => writeGranolaFolders(integrationId, fresh)),
          Effect.map((fresh) => ({ folders: fresh, cached: false })),
        ),
      onSome: ({ folders, fetchedAt }) =>
        Effect.if(
          Duration.greaterThan(Duration.millis(now - fetchedAt), GRANOLA_FOLDERS_FRESH_FOR),
          {
            // ponytail: two concurrent stale reads fork two refreshes; elect one refresher
            // with a SET NX marker on the cache key when the folder fetch gets expensive
            onTrue: () => Effect.forkDaemon(refresh).pipe(Effect.as({ folders, cached: true })),
            onFalse: () => Effect.succeed({ folders, cached: false }),
          },
        ),
    });
  }),

  RegisterGranolaWebhook: Effect.fn("integrations.registerGranolaWebhook")(function* () {
    const { org, member, user } = yield* CurrentPaid;
    const analytics = yield* AnalyticsService;
    const granola = yield* GranolaClient;

    yield* requireAdminOrOwner(member);

    const { integrationId, apiKey, webhookId } = yield* activeGranolaIntegration(
      org.id,
      REGISTER_WEBHOOK_OPERATION,
    );

    if (webhookId !== null) return { registered: true };

    const session = analytics.sessionFromAuth({ user, member, org });
    const registration = yield* granola
      .createWebhookEndpoint({
        apiKey,
        events: GRANOLA_WEBHOOK_EVENTS,
        scopes: GRANOLA_WEBHOOK_SCOPES,
        url: new URL(`/integrations/granola/webhook/${integrationId}`, backendUrl).toString(),
      })
      .pipe(
        Effect.map((endpoint) => ({
          registered: true as const,
          id: endpoint.id,
          signingSecret: Redacted.value(endpoint.signing_secret),
        })),
        Effect.catchTags({
          GranolaNotFoundError: () =>
            Effect.succeed({ registered: false as const, reason: "plan" as const }),
          GranolaForbiddenError: () =>
            Effect.succeed({ registered: false as const, reason: "scope" as const }),
        }),
        asGranolaAdapterFailure,
        mapIntegrationFailure({ provider: "Granola", operation: REGISTER_WEBHOOK_OPERATION }),
      );

    if (!registration.registered) {
      yield* writeGranolaState({
        integrationId,
        patch: { webhookRegistered: false, webhookReason: registration.reason },
      }).pipe(
        mapIntegrationFailure({ provider: "Granola", operation: REGISTER_WEBHOOK_OPERATION }),
      );

      yield* session.capture("granola_webhook_registered", {
        registered: false,
        reason: registration.reason,
      });

      return { registered: false, reason: registration.reason };
    }

    yield* writeGranolaState({
      integrationId,
      patch: { webhookRegistered: true, webhookReason: null },
      specifics: { webhookId: registration.id, webhookSecret: registration.signingSecret },
    }).pipe(
      Effect.uninterruptible,
      mapIntegrationFailure({ provider: "Granola", operation: REGISTER_WEBHOOK_OPERATION }),
    );

    yield* session.capture("granola_webhook_registered", { registered: true });

    return { registered: true };
  }),
};
