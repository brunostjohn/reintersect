import type { FlashListProps } from "@shopify/flash-list";
import { Array } from "effect";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

export const ROW_LIVE_AFTER_MS = 250;

interface ViewableRows {
  readonly viewableItems: ReadonlyArray<{ readonly key: string }>;
}

type ViewabilityPairs<Item> = NonNullable<FlashListProps<Item>["viewabilityConfigCallbackPairs"]>;

export class RowLiveness {
  readonly #listeners = new Set<() => void>();
  readonly #forced = new Set<string>();
  readonly #opened = new Set<string>();
  #visible: ReadonlySet<string> = new Set();

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly isVisible = (key: string) => this.#visible.has(key) || this.#forced.has(key);

  readonly track = ({ viewableItems }: ViewableRows) => {
    this.#visible = new Set(Array.map(viewableItems, (token) => token.key));
    this.#notify();
  };

  readonly opening =
    (listKey: string) =>
    ({ viewableItems }: ViewableRows) => {
      if (this.#opened.has(listKey) || viewableItems.length === 0) return;

      this.#opened.add(listKey);
      this.#force(Array.map(viewableItems, (token) => token.key));
    };

  readonly wake = (key: string) => {
    if (!this.isVisible(key)) this.#force([key]);
  };

  #force(keys: ReadonlyArray<string>) {
    for (const key of keys) this.#forced.add(key);
    this.#notify();
  }

  #notify() {
    for (const listener of this.#listeners) listener();
  }
}

export const RowLivenessContext = createContext<RowLiveness | undefined>(undefined);

export const useRowLiveness = <Item>(listKey = "list") => {
  const [liveness] = useState(() => new RowLiveness());
  const viewabilityConfigCallbackPairs = useMemo(
    (): ViewabilityPairs<Item> => [
      {
        viewabilityConfig: { minimumViewTime: 0 },
        onViewableItemsChanged: liveness.opening(listKey),
      },
      {
        viewabilityConfig: { minimumViewTime: ROW_LIVE_AFTER_MS },
        onViewableItemsChanged: liveness.track,
      },
    ],
    [liveness, listKey],
  );

  return { liveness, viewabilityConfigCallbackPairs };
};

const subscribeNothing = () => () => undefined;

export const useRowLive = (rowKey: string | undefined) => {
  const liveness = useContext(RowLivenessContext);
  const visible = useSyncExternalStore(
    liveness?.subscribe ?? subscribeNothing,
    () => rowKey === undefined || liveness === undefined || liveness.isVisible(rowKey),
  );
  const [latched, setLatched] = useState(visible);
  const wake = useCallback(() => {
    if (rowKey !== undefined) liveness?.wake(rowKey);

    return false;
  }, [liveness, rowKey]);

  useEffect(() => {
    if (visible) setLatched(true);
  }, [visible]);

  return { live: visible || latched, wake };
};
