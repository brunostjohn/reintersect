import type { CircleViewing } from "@reintersect/effect/schema/realtimeActivity";
import { circleViewingKey } from "@reintersect/effect/schema/realtimeActivity";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useRealtimeActivityStore } from "@/lib/realtimeActivity/context";

export const useSetViewingCircle = (target: CircleViewing | null) => {
  const store = useRealtimeActivityStore();
  const targetKey = target ? circleViewingKey(target) : null;

  useFocusEffect(
    // biome-ignore lint/correctness/useExhaustiveDependencies: targetKey is the target's stable identity; the inline target object changes reference every render
    useCallback(() => {
      if (!(store && target)) return;

      return store.registerViewingCircle(target);
    }, [store, targetKey]),
  );
};
