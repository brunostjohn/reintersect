import type { CardSectionItem } from "@/components/lists/types";
import { cardSectionItems } from "@/components/lists/cardSectionItems";

export type McpConnectionRow<C> =
  | { readonly kind: "failed" }
  | { readonly kind: "empty" }
  | { readonly kind: "connection"; readonly connection: C };

export type McpConnectionItem<C> = CardSectionItem<McpConnectionRow<C>>;

export interface McpConnectionItemsOptions<C> {
  readonly label: string;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly connections: ReadonlyArray<C>;
}

export const mcpConnectionItems = <C extends { readonly clientId: string }>({
  label,
  pending,
  failed,
  connections,
}: McpConnectionItemsOptions<C>): ReadonlyArray<McpConnectionItem<C>> => {
  if (pending) return [];

  const rows: ReadonlyArray<McpConnectionRow<C>> = [
    ...(failed ? [{ kind: "failed" as const }] : []),
    ...(!failed && connections.length === 0 ? [{ kind: "empty" as const }] : []),
    ...connections.map((connection) => ({ kind: "connection" as const, connection })),
  ];

  return cardSectionItems({
    sections: [{ key: "clients", header: label, rows }],
    rowKey: (row) => (row.kind === "connection" ? row.connection.clientId : row.kind),
  });
};
