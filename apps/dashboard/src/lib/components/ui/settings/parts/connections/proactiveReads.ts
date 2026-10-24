import type { Connection } from "@reintersect/backend/schema";
import type { ProactiveReadSource } from "@reintersect/effect/schema";
import { Array, Match, Option } from "effect";
import { isOwnedConnection, isWorkspaceIntegrationConnection } from "$lib/components/connections";
import { isMcpConnection } from "./mcpConnectionRows";

export interface ProactiveReadTarget {
  readonly source: ProactiveReadSource;
  readonly key: string;
}

export interface ProactiveReadGrant {
  readonly source: string;
  readonly key: string;
  readonly enabled: boolean;
}

export interface ProactiveReadState {
  readonly target: ProactiveReadTarget;
  readonly enabled: boolean | undefined;
  readonly failed: boolean;
}

const isWorkspaceOwned = (connection: Connection) =>
  isWorkspaceIntegrationConnection(connection) || connection.scope === "workspace";

export const proactiveReadTarget = (connection: Connection) =>
  Option.liftPredicate(connection, (row) => !isWorkspaceOwned(row)).pipe(
    Option.map((row) =>
      Match.value(row).pipe(
        Match.when(
          isMcpConnection,
          ({ mcpConnectorId }): ProactiveReadTarget => ({
            source: "mcp",
            key: mcpConnectorId,
          }),
        ),
        Match.when(
          isOwnedConnection,
          ({ toolkitSlug }): ProactiveReadTarget => ({
            source: "integration",
            key: toolkitSlug,
          }),
        ),
        Match.orElse(
          ({ toolkitSlug }): ProactiveReadTarget => ({
            source: "composio",
            key: toolkitSlug,
          }),
        ),
      ),
    ),
  );

export const proactiveReadEnabled = (
  grants: readonly ProactiveReadGrant[],
  target: ProactiveReadTarget,
) =>
  Array.some(
    grants,
    (grant) => grant.source === target.source && grant.key === target.key && grant.enabled,
  );
