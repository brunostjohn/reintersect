import type { CardEdge } from "@/components/lists/types";
import { cardRows } from "@/components/lists/cardSectionItems";

type VariableRow<V> =
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "variable"; readonly key: string; readonly variable: V }
  | { readonly kind: "add"; readonly key: string };

export type EnvironmentVariableItem<V> = VariableRow<V> & { readonly edge: CardEdge };

export interface EnvironmentVariableItemsOptions<V> {
  readonly shown: boolean;
  readonly failed: boolean;
  readonly variables: ReadonlyArray<V>;
  readonly canAdd: boolean;
}

export const environmentVariableItems = <V extends { readonly id: string }>({
  shown,
  failed,
  variables,
  canAdd,
}: EnvironmentVariableItemsOptions<V>): ReadonlyArray<EnvironmentVariableItem<V>> => {
  if (!shown) return [];

  const rows: ReadonlyArray<VariableRow<V>> = [
    ...(failed ? [{ kind: "failed" as const, key: "failed" }] : []),
    ...variables.map((variable) => ({ kind: "variable" as const, key: variable.id, variable })),
    ...(canAdd ? [{ kind: "add" as const, key: "add" }] : []),
  ];

  return cardRows(rows).map(({ row, edge }) => ({ ...row, edge }));
};
