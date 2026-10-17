import type { ViewabilityConfig, ViewToken } from "@legendapp/list/react-native";
import type { PrefetchJob } from "./types";
import { useZero } from "@reintersect/database/zero/react";
import { Array, Duration, Option, Order } from "effect";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { notePrefetchScroll, prefetchScheduler } from "./scheduler";
import { VisibleTracker } from "./visibleTracker";

export const VISIBLE_PREFETCH_LIMIT = 8;

const VISIBLE_REST_MS = 150;
const VISIBLE_OFFSCREEN_MS = Duration.toMillis(Duration.seconds(30));

const VIEWABILITY_CONFIG: ViewabilityConfig = { itemVisiblePercentThreshold: 50 };

const BY_INDEX = Order.mapInput(Order.number, ({ index }: { readonly index: number }) => index);

interface ViewableItems<T> {
  readonly viewableItems: ReadonlyArray<ViewToken<T>>;
}

export const useVisiblePrefetch = <T>(jobFor: (item: T) => PrefetchJob | null) => {
  const zero = useZero();
  const latest = useRef({ zero, jobFor });
  const [tracker] = useState(
    () =>
      new VisibleTracker({
        holder: prefetchScheduler,
        restMs: VISIBLE_REST_MS,
        offscreenMs: VISIBLE_OFFSCREEN_MS,
        limit: VISIBLE_PREFETCH_LIMIT,
        onScroll: notePrefetchScroll,
      }),
  );

  useLayoutEffect(() => {
    latest.current = { zero, jobFor };
  });

  useEffect(() => () => tracker.dispose(), [tracker]);

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: ViewableItems<T>) => {
      const { zero: current, jobFor: build } = latest.current;

      tracker.update(
        current,
        Array.filterMap(Array.sort(viewableItems, BY_INDEX), ({ item }) =>
          Option.fromNullable(build(item)),
        ),
      );
    },
    [tracker],
  );

  return useMemo(
    () => ({ onViewableItemsChanged, viewabilityConfig: VIEWABILITY_CONFIG }),
    [onViewableItemsChanged],
  );
};
