import type { ViewToken } from "@legendapp/list/react-native";
import type { PrefetchJob } from "@/lib/prefetch/types";
import { useNavigation } from "expo-router";
import { useEffect, useRef } from "react";
import { useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";

interface ViewableChange<T> {
  readonly viewableItems: ReadonlyArray<ViewToken<T>>;
}

export const useFocusedVisiblePrefetch = <T>(jobFor: (item: T) => PrefetchJob | null) => {
  const navigation = useNavigation();
  const { onViewableItemsChanged, viewabilityConfig } = useVisiblePrefetch(jobFor);
  const unseen = useRef<ViewableChange<T> | null>(null);

  useEffect(
    () =>
      navigation.addListener("focus", () => {
        const change = unseen.current;

        unseen.current = null;
        if (change !== null) onViewableItemsChanged(change);
      }),
    [navigation, onViewableItemsChanged],
  );

  return {
    viewabilityConfig,
    onViewableItemsChanged: (change: ViewableChange<T>) => {
      if (navigation.isFocused()) {
        onViewableItemsChanged(change);
        return;
      }

      unseen.current = change;
    },
  };
};
