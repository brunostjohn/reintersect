import type { ActivityEntry } from "./types";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { runMutation } from "@/lib/runMutation";

const SEEN_AFTER_MS = 1000;

type SeenEntry = Pick<ActivityEntry, "id" | "tier" | "state">;

const seenTarget = (entry: SeenEntry | undefined) =>
  entry !== undefined && entry.tier === "worthKnowing" && entry.state === "new" ? entry.id : null;

const markSeenLater = (zero: ReturnType<typeof useZero>, id: string) => {
  const timer = setTimeout(
    () => runMutation(zero.mutate(mutators.activity.markSeen({ id })), { silent: true }),
    SEEN_AFTER_MS,
  );

  return () => clearTimeout(timer);
};

export const useSeenAfterDelay = (entry: SeenEntry | undefined, onScreen: boolean) => {
  const zero = useZero();
  const target = onScreen ? seenTarget(entry) : null;

  useEffect(() => {
    if (target === null) return;

    return markSeenLater(zero, target);
  }, [target, zero]);
};

export const useSeenWhileFocused = (entry: SeenEntry | undefined) => {
  const zero = useZero();
  const target = seenTarget(entry);

  useFocusEffect(
    useCallback(() => {
      if (target === null) return;

      return markSeenLater(zero, target);
    }, [target, zero]),
  );
};
