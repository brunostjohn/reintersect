import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { sameWithin } from "@/components/lists/rowEquality";

const RANKING_DEPTH = 8;

const sameRanking = sameWithin(RANKING_DEPTH);

export const useFrozenRanking = <T>(rank: () => T, key: string) => {
  const [frozen, setFrozen] = useState(() => ({ key, value: rank() }));

  if (frozen.key === key) return frozen.value;

  const next = { key, value: rank() };

  setFrozen(next);

  return next.value;
};

export const useFocusRanking = <T>(rank: () => T, key: string) => {
  const [epoch, setEpoch] = useState(0);
  const value = useFrozenRanking(rank, `${epoch}|${key}`);
  const latest = useRef({ rank, value });

  useLayoutEffect(() => {
    latest.current = { rank, value };
  });

  useFocusEffect(
    useCallback(() => {
      const { rank: current, value: held } = latest.current;

      if (!sameRanking(held, current())) setEpoch((count) => count + 1);
    }, []),
  );

  return value;
};
