import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useRealtimeActivityStore } from "@/lib/realtimeActivity/context";

export const useSetViewingDm = (partnerId: string | undefined) => {
  const store = useRealtimeActivityStore();

  useFocusEffect(
    useCallback(() => {
      if (!(store && partnerId)) return;

      return store.registerViewingDm(partnerId);
    }, [store, partnerId]),
  );
};
