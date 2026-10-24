import type { CreateAppPayload, SetAppRedirectUrisPayload, UpdateAppPayload } from "./schemas";
import { isReservedAppSlug } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { AnalyticsService, LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";
import { scheduleInstallSearchCleanup } from "#apps/install/searchCleanup";
import { removeAppMcpConnectors } from "#mcpConnectors/appConnectors";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { dbFailure, isWorkspaceManager, loadManagedApp, requireAppsAccess } from "./access";
import { newAppCredentials } from "./credentials";
import { requirePublishedMcpHost, revokeForeignInstalls } from "./distribution";
import {
  APP_ROW_SELECT,
  DISTRIBUTION_FROM_WIRE,
  DISTRIBUTION_TO_WIRE,
  HOSTING_FROM_WIRE,
  HOSTING_TO_WIRE,
  toAppSummary,
} from "./dto";
import { AppFieldManagedByManifestError, AppSlugUnavailableError } from "./errors";
import { killHostedApp } from "./hostedRuntime";

const MANIFEST_OWNED_FIELDS = ["name", "description", "endpointUrl"] as const;

const APPS_LIST_LIMIT = 200;

export const listApps = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { org, member } = yield* requireAppsAccess;
  const apps = yield* db.app
    .findMany({
      where: {
        organizationId: org.id,
        system: false,
        ...(isWorkspaceManager(member) ? {} : { ownerMemberId: member.id }),
      },
      orderBy: { createdAt: "desc" },
      take: APPS_LIST_LIMIT,
      select: APP_ROW_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to list apps")));

  return Array.map(apps, toAppSummary);
});

export const createApp = Effect.fn("apps.create")(function* (
  payload: typeof CreateAppPayload.Type,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const current = yield* requireAppsAccess;

  if (isReservedAppSlug(payload.slug)) {
    return yield* new AppSlugUnavailableError({ slug: payload.slug, reason: "reserved" });
  }

  const holder = yield* db.app
    .findUnique({ where: { slug: payload.slug }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to check the app slug")));

  if (holder !== null) {
    return yield* new AppSlugUnavailableError({ slug: payload.slug, reason: "taken" });
  }

  const credentials = yield* newAppCredentials;
  const created = yield* db.app
    .create({
      data: {
        id: credentials.appId,
        slug: payload.slug,
        name: payload.name,
        description: payload.description ?? null,
        organizationId: current.org.id,
        ownerMemberId: current.member.id,
        hosting: HOSTING_FROM_WIRE[payload.hosting],
        distribution: DISTRIBUTION_FROM_WIRE[payload.distribution ?? "private"],
        endpointUrl: payload.hosting === "self" ? (payload.endpointUrl ?? null) : null,
        clientId: credentials.clientId,
        secret: credentials.secret,
      },
      select: APP_ROW_SELECT,
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeedNone),
      Effect.mapError(dbFailure("Failed to create the app")),
    );

  if (Option.isNone(created)) {
    return yield* new AppSlugUnavailableError({ slug: payload.slug, reason: "taken" });
  }

  yield* analytics.sessionFromAuth(current).capture("app_created", {
    app_id: credentials.appId,
    hosting: HOSTING_TO_WIRE[created.value.hosting],
    distribution: DISTRIBUTION_TO_WIRE[created.value.distribution],
    created_via: "dashboard",
  });

  return {
    app: toAppSummary(created.value),
    clientSecret: credentials.clientSecret,
    signingSecret: credentials.signingSecret,
  };
});

export const updateApp = Effect.fn("apps.update")(function* ({
  appId,
  ...changes
}: typeof UpdateAppPayload.Type) {
  const db = yield* PrismaService;

  const { app } = yield* loadManagedApp({ appId });
  const manifestOwned = Array.filter(
    MANIFEST_OWNED_FIELDS,
    (field) => changes[field] !== undefined && changes[field] !== app[field],
  );
  const distribution = Option.map(
    Option.fromNullable(changes.distribution),
    (wire) => DISTRIBUTION_FROM_WIRE[wire],
  );
  const { updated, revoked } = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db
        .$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${appId} FOR UPDATE`)
        .pipe(Effect.mapError(dbFailure("Failed to lock the app")));

      const version = yield* db.appVersion
        .findFirst({ where: { appId }, select: { id: true } })
        .pipe(Effect.mapError(dbFailure("Failed to load the app versions")));

      if (version !== null && Array.isNonEmptyReadonlyArray(manifestOwned)) {
        return yield* new AppFieldManagedByManifestError({ appId, fields: manifestOwned });
      }

      const row = yield* db.app
        .update({
          where: { id: appId },
          data: {
            name: changes.name,
            description: changes.description,
            endpointUrl: app.hosting === "SelfHosted" ? changes.endpointUrl : undefined,
            distribution: Option.getOrUndefined(distribution),
          },
          select: APP_ROW_SELECT,
        })
        .pipe(Effect.mapError(dbFailure("Failed to update the app")));

      yield* Effect.when(
        requirePublishedMcpHost(row),
        () => app.distribution === "Private" && row.distribution === "Link",
      );

      const revokedForeign = yield* Effect.if(
        app.distribution === "Link" && row.distribution === "Private",
        {
          onTrue: () => revokeForeignInstalls(row),
          onFalse: () => Effect.succeed({ installIds: [], connectorIds: [] }),
        },
      );

      return { updated: row, revoked: revokedForeign };
    }),
  );

  yield* scheduleInstallSearchCleanup(revoked.installIds);
  yield* scheduleMcpConnectorToolsSync(revoked.connectorIds);

  return toAppSummary(updated);
});

export const setAppRedirectUris = Effect.fn("apps.setRedirectUris")(function* ({
  appId,
  redirectUris,
}: typeof SetAppRedirectUrisPayload.Type) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  const updated = yield* db.app
    .update({
      where: { id: appId },
      data: { redirectUris: Array.dedupe(redirectUris) },
      select: APP_ROW_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to save the redirect URIs")));

  return toAppSummary(updated);
});

export const archiveApp = Effect.fn("apps.archive")(function* (appId: string) {
  const db = yield* PrismaService;

  const { app } = yield* loadManagedApp({ appId, allowArchived: true });

  if (app.archivedAt !== null) return toAppSummary(app);

  const archivedAt = new Date(yield* Clock.currentTimeMillis);
  const { archived, suspended, removedConnectors } = yield* db
    .$transaction(
      Effect.gen(function* () {
        const live = yield* db.appInstall.findMany({
          where: { appId, status: { in: [...LIVE_APP_INSTALL_STATUSES] } },
          select: { id: true },
        });
        const installIds = Array.map(live, ({ id }) => id);

        yield* db.appInstall.updateMany({
          where: { id: { in: installIds } },
          data: { status: "Suspended" },
        });
        const removed = yield* removeAppMcpConnectors({ appId });

        const row = yield* db.app.update({
          where: { id: appId },
          data: { archivedAt },
          select: APP_ROW_SELECT,
        });

        return { archived: row, suspended: installIds, removedConnectors: removed };
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to archive the app")));

  yield* scheduleInstallSearchCleanup(suspended);
  yield* scheduleMcpConnectorToolsSync(removedConnectors);

  const runtimeWarning = yield* killHostedApp(archived);

  return { ...toAppSummary(archived), runtimeWarning: Option.getOrUndefined(runtimeWarning) };
});
