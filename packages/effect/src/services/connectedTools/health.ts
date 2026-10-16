import type { ConnectedToolActor, ConnectedToolScope } from "#services/connectedTools/types";
import type { ComposioConnections, HealthByToolkit } from "./catalogTypes";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { invalidateConnectionState } from "./catalogConnections";

export const CONNECTOR_HEALTH_WINDOW = Duration.hours(1);

export const ConnectorFailureReason = Schema.Literal("unauthorized", "forbidden", "missing");

export type ConnectorFailureReason = typeof ConnectorFailureReason.Type;

export const ConnectorHealthRecord = Schema.Struct({
  reason: ConnectorFailureReason,
  connectedAccountId: Schema.String,
  failedAt: Schema.Number,
});

export type ConnectorHealthRecord = typeof ConnectorHealthRecord.Type;

const StoredHealthRecord = Schema.parseJson(ConnectorHealthRecord);

export interface ConnectorHealthKeyOptions {
  readonly actor: ConnectedToolActor;
  readonly toolkit: string;
  readonly scope: ConnectedToolScope;
}

const scopeOwner = ({ actor, scope }: Pick<ConnectorHealthKeyOptions, "actor" | "scope">) =>
  scope === "personal" ? actor.memberId : "workspace";

export const connectorHealthKey = (options: ConnectorHealthKeyOptions) =>
  `reintersect::connected-tools::health::{${options.actor.orgId}}::${scopeOwner(options)}::${options.toolkit}`;

export const mcpSnapshotHealthKey = (connectorId: string) =>
  `reintersect::connected-tools::health::mcp-snapshot::${connectorId}`;

export interface ConnectorAuthFailure extends ConnectorHealthKeyOptions {
  readonly connectedAccountId: string;
  readonly reason: ConnectorFailureReason;
}

const writeHealthRecord = Effect.fn("connectedTools.health.write")(function* (
  failure: ConnectorAuthFailure,
) {
  const redis = yield* RedisClientService;

  const failedAt = yield* Clock.currentTimeMillis;
  const record: ConnectorHealthRecord = {
    reason: failure.reason,
    connectedAccountId: failure.connectedAccountId,
    failedAt,
  };

  yield* redis.set(connectorHealthKey(failure), JSON.stringify(record), {
    expire: CONNECTOR_HEALTH_WINDOW,
  });
});

export const recordConnectorAuthFailure = Effect.fn("connectedTools.health.recordFailure")(
  function* (failure: ConnectorAuthFailure) {
    yield* Effect.annotateCurrentSpan({
      "connectedTools.toolkit": failure.toolkit,
      "connectedTools.scope": failure.scope,
      "connectedTools.reason": failure.reason,
    });

    yield* writeHealthRecord(failure).pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Could not record a connected-tools auth failure", {
          cause,
          toolkit: failure.toolkit,
          scope: failure.scope,
        }),
      ),
    );
    yield* invalidateConnectionState({ actor: failure.actor, scope: failure.scope });
  },
);

export const clearConnectorAuthFailure = Effect.fn("connectedTools.health.clearFailure")(function* (
  options: ConnectorHealthKeyOptions,
) {
  const redis = yield* RedisClientService;

  yield* redis
    .delete(connectorHealthKey(options))
    .pipe(
      Effect.catchAll((cause) =>
        Effect.logDebug("Could not clear a connected-tools auth failure", { cause }),
      ),
    );
});

interface ScopeHealthOptions extends ConnectorHealthKeyOptions {
  readonly accountId: Option.Option<string>;
}

const scopeHealthy = Effect.fn("connectedTools.health.readScope")(function* (
  options: ScopeHealthOptions,
) {
  const redis = yield* RedisClientService;

  if (Option.isNone(options.accountId)) return true;

  const stored = yield* redis
    .get(connectorHealthKey(options))
    .pipe(
      Effect.catchAll((cause) =>
        Effect.logDebug("Could not read a connected-tools health record", { cause }).pipe(
          Effect.as(null),
        ),
      ),
    );

  return pipe(
    Option.fromNullable(stored),
    Option.flatMap(Schema.decodeUnknownOption(StoredHealthRecord)),
    Option.match({
      onNone: () => true,
      onSome: (record) => record.connectedAccountId !== options.accountId.pipe(Option.getOrNull),
    }),
  );
});

export interface ReadToolkitHealthOptions {
  readonly actor: ConnectedToolActor;
  readonly connections: ComposioConnections;
  readonly toolkits: ReadonlyArray<string>;
}

export const readToolkitHealth = Effect.fn("connectedTools.health.read")(function* ({
  actor,
  connections,
  toolkits,
}: ReadToolkitHealthOptions) {
  const entries = yield* Effect.forEach(
    Array.filterMap(toolkits, (toolkit) => Option.fromNullable(connections.get(toolkit))),
    (connection) =>
      Effect.all({
        user: scopeHealthy({
          actor,
          toolkit: connection.toolkit,
          scope: "personal",
          accountId: connection.personalAccountId,
        }),
        workspace: scopeHealthy({
          actor,
          toolkit: connection.toolkit,
          scope: "workspace",
          accountId: connection.workspaceAccountId,
        }),
      }).pipe(Effect.map((health) => [connection.toolkit, health] as const)),
    { concurrency: 8 },
  );

  return new Map(entries) satisfies HealthByToolkit;
});

export const recordMcpSnapshotFailure = Effect.fn("connectedTools.health.recordSnapshotFailure")(
  function* (connectorId: string) {
    const redis = yield* RedisClientService;

    const failedAt = yield* Clock.currentTimeMillis;

    yield* redis
      .set(mcpSnapshotHealthKey(connectorId), String(failedAt), {
        expire: CONNECTOR_HEALTH_WINDOW,
      })
      .pipe(
        Effect.catchAll((cause) =>
          Effect.logWarning("Could not record an MCP snapshot failure", { cause, connectorId }),
        ),
      );
  },
);

export const clearMcpSnapshotFailure = Effect.fn("connectedTools.health.clearSnapshotFailure")(
  function* (connectorId: string) {
    const redis = yield* RedisClientService;

    yield* redis
      .delete(mcpSnapshotHealthKey(connectorId))
      .pipe(
        Effect.catchAll((cause) =>
          Effect.logDebug("Could not clear an MCP snapshot failure", { cause, connectorId }),
        ),
      );
  },
);

export const failingMcpSnapshots = Effect.fn("connectedTools.health.failingSnapshots")(function* (
  connectorIds: ReadonlyArray<string>,
) {
  const redis = yield* RedisClientService;

  const failing = yield* Effect.forEach(
    connectorIds,
    (connectorId) =>
      redis.has(mcpSnapshotHealthKey(connectorId)).pipe(
        Effect.orElseSucceed(() => false),
        Effect.map((present) => Option.liftPredicate(connectorId, () => present)),
      ),
    { concurrency: 8 },
  );

  return Array.getSomes(failing);
});
