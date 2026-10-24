import type { ConnectionScope } from "@reintersect/backend/schema";
import type { QueryResultDetails } from "@reintersect/database/zero";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { CardEdge } from "@/components/lists/types";
import type {
  ProactiveReadGrants,
  ProactiveReadGrantsStatus,
  ProactiveReadState,
  ProactiveReadTarget,
} from "@/components/settings/agents/types";
import { integrationToolkitSlug } from "@reintersect/effect/schema/integrations";
import { Array } from "effect";
import { cardRows } from "@/components/lists/cardSectionItems";

type EdgedRow<R> = R & { readonly edge: CardEdge };

type ConnectionRow<C, O> =
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "empty"; readonly key: string; readonly title: string }
  | {
      readonly kind: "connection";
      readonly key: string;
      readonly connection: C;
      readonly proactiveRead: ProactiveReadState | undefined;
    }
  | {
      readonly kind: "owned";
      readonly key: string;
      readonly owned: O;
      readonly proactiveRead: ProactiveReadState;
    }
  | { readonly kind: "workspaceOwned"; readonly key: string; readonly owned: O }
  | { readonly kind: "add"; readonly key: string };

export type ConnectionListItem<C, O> =
  | EdgedRow<ConnectionRow<C, O>>
  | { readonly kind: "footer"; readonly key: string; readonly text: string };

type ToolkitRow<T> =
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "toolkit"; readonly key: string; readonly toolkit: T }
  | { readonly kind: "noResults"; readonly key: string };

export type ToolkitListItem<T> = EdgedRow<ToolkitRow<T>>;

export interface ProactiveConnection {
  readonly id: string;
  readonly toolkitSlug: string;
  readonly scope?: ConnectionScope;
}

export interface ProactiveOwnedConnection {
  readonly id: string;
  readonly provider: IntegrationProviderValue;
}

const withEdges = <R extends object>(rows: ReadonlyArray<R>): ReadonlyArray<EdgedRow<R>> =>
  cardRows(rows).map(({ row, edge }) => ({ ...row, edge }));

const isPersonal = ({ scope }: ProactiveConnection) => scope !== "workspace";

export interface NeedsProactiveGrantsOptions {
  readonly connections: ReadonlyArray<ProactiveConnection>;
  readonly owned: ReadonlyArray<unknown>;
}

export const needsProactiveGrants = ({ connections, owned }: NeedsProactiveGrantsOptions) =>
  owned.length > 0 || Array.some(connections, isPersonal);

export const proactiveGrantsStatus = (
  details: QueryResultDetails["type"],
  rowCount: number,
): ProactiveReadGrantsStatus => {
  if (details === "error") return "failed";
  if (details !== "unknown" || rowCount > 0) return "ready";

  return "loading";
};

const proactiveReadState = (
  grants: ProactiveReadGrants,
  target: ProactiveReadTarget,
): ProactiveReadState => ({
  target,
  enabled:
    grants.status === "loading"
      ? undefined
      : Array.some(
          grants.rows,
          (grant) => grant.source === target.source && grant.key === target.key && grant.enabled,
        ),
  failed: grants.status === "failed",
});

export interface ConnectionListItemsOptions<C, O> {
  readonly connections: ReadonlyArray<C>;
  readonly owned: ReadonlyArray<O>;
  readonly workspaceOwned: ReadonlyArray<O>;
  readonly loadFailed: boolean;
  readonly emptyTitle: string | null;
  readonly footer: string | undefined;
  readonly grants: ProactiveReadGrants;
}

export const connectionListItems = <
  C extends ProactiveConnection,
  O extends ProactiveOwnedConnection,
>({
  connections,
  owned,
  workspaceOwned,
  loadFailed,
  emptyTitle,
  footer,
  grants,
}: ConnectionListItemsOptions<C, O>): ReadonlyArray<ConnectionListItem<C, O>> => {
  const rows: ReadonlyArray<ConnectionRow<C, O>> = [
    ...(loadFailed ? [{ kind: "failed" as const, key: "failed" }] : []),
    ...(emptyTitle === null ? [] : [{ kind: "empty" as const, key: "empty", title: emptyTitle }]),
    ...connections.map((connection) => ({
      kind: "connection" as const,
      key: `connection:${connection.id}`,
      connection,
      proactiveRead: isPersonal(connection)
        ? proactiveReadState(grants, { source: "composio", key: connection.toolkitSlug })
        : undefined,
    })),
    ...owned.map((row) => ({
      kind: "owned" as const,
      key: `owned:${row.id}`,
      owned: row,
      proactiveRead: proactiveReadState(grants, {
        source: "integration",
        key: integrationToolkitSlug(row.provider),
      }),
    })),
    ...workspaceOwned.map((row) => ({
      kind: "workspaceOwned" as const,
      key: `workspace:${row.id}`,
      owned: row,
    })),
    { kind: "add", key: "add" },
  ];

  return [
    ...withEdges(rows),
    ...(footer === undefined ? [] : [{ kind: "footer" as const, key: "footer", text: footer }]),
  ];
};

export interface ToolkitListItemsOptions<T> {
  readonly toolkits: ReadonlyArray<T>;
  readonly failed: boolean;
  readonly settled: boolean;
}

export const toolkitListItems = <T extends { readonly slug: string }>({
  toolkits,
  failed,
  settled,
}: ToolkitListItemsOptions<T>): ReadonlyArray<ToolkitListItem<T>> =>
  withEdges<ToolkitRow<T>>([
    ...(failed ? [{ kind: "failed" as const, key: "failed" }] : []),
    ...toolkits.map((toolkit) => ({ kind: "toolkit" as const, key: toolkit.slug, toolkit })),
    ...(settled && toolkits.length === 0 ? [{ kind: "noResults" as const, key: "noResults" }] : []),
  ]);
