import type { McpRegistrationMode } from "@reintersect/database/generatedClient";
import { ReintersectAppManifestMcpSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  connectorStatusFor,
  LIVE_APP_INSTALL_STATUSES,
  McpConnect,
  McpOAuthRegistrationError,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { availableConnectorSlug } from "./slug";
import { scheduleConnectorSnapshot } from "./snapshots";

type AppMcp = typeof ReintersectAppManifestMcpSchema.Type;

type AppConnectorWhere = Prisma.McpConnectorWhereInput & { readonly appId: string };

interface AppConnectorServer {
  readonly url: string;
  readonly registrationMode: McpRegistrationMode;
}

interface SyncAppMcpConnectorOptions {
  readonly appId: string;
  readonly organizationId: string;
  readonly memberId: Option.Option<string>;
}

const APP_CONNECTOR_SYNC_CONCURRENCY = 4;

const StoredMcpSchema = Schema.Struct({ mcp: Schema.optional(ReintersectAppManifestMcpSchema) });

const signedByReintersect = (server: AppMcp) => server.auth !== "oauth";

const sameServer = (connector: AppConnectorServer, server: AppMcp) =>
  connector.url === server.url &&
  (connector.registrationMode === "ReintersectAuth") === signedByReintersect(server);

export const storedManifestMcp = (manifest: unknown) =>
  Option.flatMap(Schema.decodeUnknownOption(StoredMcpSchema)(manifest), ({ mcp }) =>
    Option.fromNullable(mcp),
  );

export const removeAppMcpConnectors = Effect.fn("mcpConnectors.removeAppConnectors")(function* (
  where: AppConnectorWhere,
) {
  const db = yield* PrismaService;

  const removed = yield* db.mcpConnector.findMany({ where, select: { id: true } });
  const connectorIds = Array.map(removed, ({ id }) => id);

  yield* db.mcpConnector.deleteMany({ where: { id: { in: connectorIds } } });

  return connectorIds;
});

const appRegistrationOf = Effect.fn("mcpConnectors.appRegistration")(function* (server: AppMcp) {
  const connect = yield* McpConnect;

  if (signedByReintersect(server)) {
    return {
      registrationMode: "ReintersectAuth" as const,
      resource: server.url,
      issuer: null,
      scopesSupported: [],
    };
  }

  const inspection = yield* connect.inspectAuthorization(server.url);
  const registrationMode = yield* Option.match(inspection.registrationMode, {
    onNone: () => Effect.fail(new McpOAuthRegistrationError({ reason: "Unsupported" })),
    onSome: Effect.succeed,
  });

  return {
    registrationMode,
    resource: inspection.resource,
    issuer: inspection.issuer,
    scopesSupported: [...inspection.scopesSupported],
  };
});

export const syncAppMcpConnector = Effect.fn("mcpConnectors.syncAppConnector")(
  function* ({ appId, organizationId, memberId }: SyncAppMcpConnectorOptions) {
    const db = yield* PrismaService;

    const install = yield* db.appInstall.findFirst({
      where: {
        appId,
        organizationId,
        kind: "Workspace",
        status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        app: { select: { slug: true, name: true } },
        version: { select: { manifest: true } },
      },
    });
    const declared = Option.flatMap(Option.fromNullable(install), (live) =>
      Option.map(storedManifestMcp(live.version.manifest), (mcp) => ({ ...live, server: mcp })),
    );

    if (Option.isNone(declared)) {
      const removed = yield* removeAppMcpConnectors({ appId, organizationId });

      yield* scheduleMcpConnectorToolsSync(removed);

      return;
    }

    const { id: installId, app, server } = declared.value;
    const existing = yield* db.mcpConnector.findFirst({
      where: { appId, organizationId },
      select: { id: true, name: true, status: true, url: true, registrationMode: true },
    });

    if (existing !== null && sameServer(existing, server)) {
      const renamed = existing.name !== app.name;

      yield* Effect.when(
        db.mcpConnector.update({ where: { id: existing.id }, data: { name: app.name } }),
        () => renamed,
      );
      yield* Effect.when(scheduleMcpConnectorToolsSync([existing.id]), () => renamed);

      return;
    }

    const registration = yield* appRegistrationOf(server);
    const written = yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "AppInstall" WHERE "id" = ${installId} FOR UPDATE`,
        );

        const live = yield* db.appInstall.count({
          where: { id: installId, status: { in: [...LIVE_APP_INSTALL_STATUSES] } },
        });

        if (live === 0) {
          const removed = yield* removeAppMcpConnectors({ appId, organizationId });

          return { kept: Option.none<string>(), removed };
        }

        const connector = yield* Option.match(Option.fromNullable(existing), {
          onNone: () =>
            availableConnectorSlug({ organizationId, name: app.slug }).pipe(
              Effect.flatMap((slug) =>
                db.mcpConnector.create({
                  data: {
                    organizationId,
                    appId,
                    slug,
                    name: app.name,
                    url: server.url,
                    ...registration,
                    createdByMemberId: Option.getOrNull(memberId),
                  },
                  select: { id: true },
                }),
              ),
            ),
          onSome: ({ id, status }) =>
            db.mcpConnector.update({
              where: { id },
              data: {
                name: app.name,
                url: server.url,
                ...registration,
                toolSnapshot: [],
                toolSnapshotAt: null,
                ttlMs: null,
                era: "Modern",
                discoverResult: Prisma.DbNull,
                status: connectorStatusFor(status, []),
                connections: { deleteMany: {} },
              },
              select: { id: true },
            }),
        });

        return { kept: Option.some(connector.id), removed: [] };
      }),
    );

    yield* scheduleMcpConnectorToolsSync([...written.removed, ...Option.toArray(written.kept)]);
    yield* Effect.transposeMapOption(written.kept, (connectorId) =>
      scheduleConnectorSnapshot({ connectorId, memberId }),
    );
  },
  (effect, { appId, organizationId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Could not sync the app MCP server",
        context: { appId, organizationId },
      }),
    ),
);

export const syncAppMcpConnectors = Effect.fn("mcpConnectors.syncAppConnectors")(
  function* (appId: string) {
    const db = yield* PrismaService;

    const installs = yield* db.appInstall.findMany({
      where: { appId, kind: "Workspace", status: { in: [...LIVE_APP_INSTALL_STATUSES] } },
      select: { organizationId: true },
    });
    const connectors = yield* db.mcpConnector.findMany({
      where: { appId },
      select: { organizationId: true },
    });

    yield* Effect.forEach(
      Array.dedupe(Array.map([...installs, ...connectors], ({ organizationId }) => organizationId)),
      (organizationId) => syncAppMcpConnector({ appId, organizationId, memberId: Option.none() }),
      { concurrency: APP_CONNECTOR_SYNC_CONCURRENCY, discard: true },
    );
  },
  (effect, appId) =>
    effect.pipe(
      logAndIgnoreFailure({ label: "Could not sync the app MCP servers", context: { appId } }),
    ),
);
