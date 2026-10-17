import type { LegendListRenderItemProps } from "@legendapp/list/react-native";
import type { ReactNode } from "react";
import { createContext, createElement, useCallback, useContext, useState } from "react";

interface OwnedValue<T> {
  readonly owner: string | undefined;
  readonly value: T;
}

export const ListRowKeyContext = createContext<string | undefined>(undefined);

export const useListRowKey = () => useContext(ListRowKeyContext);

export const useRowOwnedState = <T>(initial: T) => {
  const owner = useListRowKey();
  const [owned, setOwned] = useState<OwnedValue<T>>(() => ({ owner, value: initial }));

  if (owned.owner !== owner) setOwned({ owner, value: initial });

  const setValue = useCallback(
    (next: T) =>
      setOwned((current) => (current.owner === owner ? { owner, value: next } : current)),
    [owner],
  );

  return [owned.owner === owner ? owned.value : initial, setValue] as const;
};

export const withListRowKey =
  <T>(
    keyOf: (item: T, index: number) => string,
    renderItem: (props: LegendListRenderItemProps<T>) => ReactNode,
  ) =>
  (props: LegendListRenderItemProps<T>) =>
    createElement(
      ListRowKeyContext.Provider,
      { value: keyOf(props.item, props.index) },
      renderItem(props),
    );
