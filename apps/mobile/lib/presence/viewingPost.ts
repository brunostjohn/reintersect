import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useRealtimeActivityStore } from "@/lib/realtimeActivity/context";

export const useSetViewingPost = (postId: string) => {
  const store = useRealtimeActivityStore();

  useFocusEffect(
    useCallback(() => {
      if (!store) return;

      return store.registerViewingPost(postId);
    }, [store, postId]),
  );
};
