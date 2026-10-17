import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Duration } from "effect";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";

const LOOKED_AT_PING_MS = Duration.toMillis(Duration.minutes(4));
const LOOKED_AT_SETTLE_MS = Duration.toMillis(Duration.millis(400));

const useAppForeground = () => {
  const [foreground, setForeground] = useState(AppState.currentState !== "background");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setForeground(state !== "background"),
    );

    return () => subscription.remove();
  }, []);

  return foreground;
};

export const useHomeLookedAt = (enabled: boolean) => {
  const z = useZero();
  const foreground = useAppForeground();
  const [pingedAt, setPingedAt] = useState(0);
  const live = enabled && foreground;

  useFocusEffect(
    useCallback(() => {
      if (!live) return;

      const ping = () => {
        setPingedAt(Date.now());
        runMutation(z.mutate(mutators.home.lookedAt({})), { silent: true });
      };
      const settle = setTimeout(ping, LOOKED_AT_SETTLE_MS);
      const timer = setInterval(ping, LOOKED_AT_PING_MS);

      return () => {
        clearTimeout(settle);
        clearInterval(timer);
      };
    }, [live, z]),
  );

  return pingedAt;
};
