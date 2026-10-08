import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";

export const usePostActivityRead = (postId: string, activityId: string | null | undefined) => {
  const zero = useZero();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const markedKey = useRef<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!(focused && active)) {
      markedKey.current = null;
      return;
    }
    if (!activityId) return;
    const key = `${postId}:${activityId}`;
    if (markedKey.current === key) return;
    markedKey.current = key;
    runMutation(
      zero.mutate(
        mutators.post.clearUnreadActivity({
          id: createId(),
          postId,
          throughActivityId: activityId,
        }),
      ),
      { silent: true },
    );
  }, [active, activityId, focused, postId, zero]);
};
