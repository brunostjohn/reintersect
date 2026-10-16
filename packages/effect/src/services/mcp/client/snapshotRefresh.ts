import type { McpListedTools, RefreshMcpToolSnapshotOptions } from "./types";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { ADMIN_ROLES } from "#services/apps/registry/adminRoles";
import { databaseUnavailable } from "#services/mcp/oauth/connectionStore";
import {
  McpConnectorNotFoundError,
  McpConnectorUnavailableError,
  McpInsufficientScopeError,
} from "#services/mcp/oauth/errors";
import { McpAppClients } from "./client";
import { decodeToolSnapshot, loadClientConnector } from "./connector";
import { McpUnauthorizedError, McpUnsupportedProtocolVersionError } from "./errors";
import {
  connectorStatusFor,
  mergeToolSnapshot,
  reconsentReasonsOf,
  snapshotTtlMs,
} from "./snapshot";

const isSkippableSnapshotFailure = Schema.is(
  Schema.Union(
    McpUnauthorizedError,
    McpInsufficientScopeError,
    McpUnsupportedProtocolVersionError,
    McpConnectorUnavailableError,
  ),
);

const toJsonColumn =
  <A, I>(schema: Schema.Schema<A, I>) =>
  (value: unknown) =>
    Schema.decodeUnknown(Schema.parseJson(schema))(JSON.stringify(value)).pipe(Effect.orDie);

const snapshotMemberFor = Effect.fn("mcpClient.snapshotMember")(function* (
  options: RefreshMcpToolSnapshotOptions,
) {
  const db = yield* PrismaService;

  const healthy = (where: Prisma.McpConnectionWhereInput) =>
    db.mcpConnection
      .findFirst({
        where: { connectorId: options.connectorId, refreshFailedAt: null, ...where },
        orderBy: { updatedAt: "desc" },
        select: { memberId: true },
      })
      .pipe(
        Effect.mapError(databaseUnavailable),
        Effect.map((connection) => Option.fromNullable(connection?.memberId)),
      );

  const admin = yield* healthy({
    member: { role: { in: [...ADMIN_ROLES] }, deactivated: false },
  });

  if (Option.isSome(admin)) return admin;

  const preferred = yield* Effect.transposeMapOption(options.memberId, (memberId) =>
    healthy({ memberId }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(preferred)) return preferred;

  return yield* healthy({});
});

const signedSnapshotMemberFor = Effect.fn("mcpClient.signedSnapshotMember")(function* (
  organizationId: string,
  options: RefreshMcpToolSnapshotOptions,
) {
  const db = yield* PrismaService;

  if (Option.isSome(options.memberId)) return options.memberId;

  const admin = yield* db.member
    .findFirst({
      where: { organizationId, role: { in: [...ADMIN_ROLES] }, deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    })
    .pipe(Effect.mapError(databaseUnavailable));

  return Option.map(Option.fromNullable(admin), ({ id }) => id);
});

interface PersistToolSnapshotOptions {
  readonly connectorId: string;
  readonly listed: McpListedTools;
}

const persistToolSnapshot = Effect.fn("mcpClient.persistToolSnapshot")(function* ({
  connectorId,
  listed,
}: PersistToolSnapshotOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db
        .$queryRaw(
          Prisma.sql`SELECT "id" FROM "McpConnector" WHERE "id" = ${connectorId} FOR UPDATE`,
        )
        .pipe(Effect.mapError(databaseUnavailable));

      const current = yield* db.mcpConnector
        .findUnique({ where: { id: connectorId }, select: { status: true, toolSnapshot: true } })
        .pipe(
          Effect.mapError(databaseUnavailable),
          Effect.flatMap(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(new McpConnectorNotFoundError({ connectorId })),
          ),
        );
      const tools = mergeToolSnapshot(decodeToolSnapshot(current.toolSnapshot), listed.tools);
      const status = connectorStatusFor(current.status, tools);
      const toolSnapshot = yield* toJsonColumn(Schema.Array(ReintersectAppJsonObjectSchema))(tools);
      const discoverResult = yield* Option.match(listed.discoverResult, {
        onNone: () => Effect.succeed(Prisma.DbNull),
        onSome: toJsonColumn(ReintersectAppJsonObjectSchema),
      });

      yield* db.mcpConnector
        .update({
          where: { id: connectorId },
          data: {
            toolSnapshot,
            toolSnapshotAt: new Date(now),
            ttlMs: snapshotTtlMs(listed),
            era: listed.era,
            discoverResult,
            status,
          },
        })
        .pipe(Effect.mapError(databaseUnavailable));

      return { status, tools };
    }),
  );
});

export const refreshMcpToolSnapshot = Effect.fn("mcpClient.refreshToolSnapshot")(function* (
  options: RefreshMcpToolSnapshotOptions,
) {
  const clients = yield* McpAppClients;

  const { connectorId } = options;

  yield* Effect.annotateCurrentSpan("mcp.connector_id", connectorId);

  const connector = yield* loadClientConnector(connectorId);
  const memberId = yield* Effect.if(connector.registrationMode === "ReintersectAuth", {
    onTrue: () => signedSnapshotMemberFor(connector.organizationId, options),
    onFalse: () => snapshotMemberFor(options),
  });

  if (connector.status === "Disabled" || Option.isNone(memberId)) {
    yield* Effect.logInfo("Skipped an MCP tool snapshot", {
      connectorId,
      reason: connector.status === "Disabled" ? "disabled" : "no-connection",
    });

    return Option.none();
  }

  const listed = yield* Effect.scoped(
    Effect.flatMap(clients.session({ negotiation: "fresh" }), (session) =>
      session.listTools({ connectorId, memberId: memberId.value }),
    ),
  ).pipe(
    Effect.asSome,
    Effect.catchIf(isSkippableSnapshotFailure, (error) =>
      Effect.logWarning("Could not list MCP tools for a snapshot", {
        connectorId,
        reason: error._tag,
      }).pipe(Effect.as(Option.none())),
    ),
  );

  return yield* Effect.transposeMapOption(listed, (tools) =>
    persistToolSnapshot({ connectorId, listed: tools }).pipe(
      Effect.map(({ status, tools: snapshot }) => ({
        status,
        toolCount: snapshot.length,
        reconsentCount: Array.filter(snapshot, (tool) => reconsentReasonsOf(tool).length > 0)
          .length,
      })),
    ),
  );
});
