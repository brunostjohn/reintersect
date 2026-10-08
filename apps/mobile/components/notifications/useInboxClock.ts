import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

const TICK_MS = 60_000;

export const useInboxClock = () => {
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), TICK_MS);
      return () => clearInterval(timer);
    }, []),
  );

  return now;
};
