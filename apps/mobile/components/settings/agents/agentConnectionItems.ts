import type { CardEdge } from "@/components/lists/types";
import { cardRows } from "@/components/lists/cardSectionItems";

type EdgedRow<R> = R & { readonly edge: CardEdge };

type ConnectionRow<C, O> =
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "empty"; readonly key: string; readonly title: string }
  | { readonly kind: "connection"; readonly key: string; readonly connection: C }
  | { readonly kind: "owned"; readonly key: string; readonly owned: O }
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

const withEdges = <R extends object>(rows: ReadonlyArray<R>): ReadonlyArray<EdgedRow<R>> =>
  cardRows(rows).map(({ row, edge }) => ({ ...row, edge }));

export interface ConnectionListItemsOptions<C, O> {
  readonly connections: ReadonlyArray<C>;
  readonly owned: ReadonlyArray<O>;
  readonly workspaceOwned: ReadonlyArray<O>;
  readonly loadFailed: boolean;
  readonly emptyTitle: string | null;
  readonly footer: string | undefined;
}

export const connectionListItems = <
  C extends { readonly id: string },
  O extends { readonly id: string },
>({
  connections,
  owned,
  workspaceOwned,
  loadFailed,
  emptyTitle,
  footer,
}: ConnectionListItemsOptions<C, O>): ReadonlyArray<ConnectionListItem<C, O>> => {
  const rows: ReadonlyArray<ConnectionRow<C, O>> = [
    ...(loadFailed ? [{ kind: "failed" as const, key: "failed" }] : []),
    ...(emptyTitle === null ? [] : [{ kind: "empty" as const, key: "empty", title: emptyTitle }]),
    ...connections.map((connection) => ({
      kind: "connection" as const,
      key: `connection:${connection.id}`,
      connection,
    })),
    ...owned.map((row) => ({ kind: "owned" as const, key: `owned:${row.id}`, owned: row })),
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
