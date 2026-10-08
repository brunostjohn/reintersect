import type { CurrentConversion } from "./types";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { useMe } from "@/hooks/useMe";
import { useCircleConnectionState } from "./circleConnectionContext";
import {
  conversionPhase,
  conversionPhaseChangeIn,
  pendingConversion,
} from "./conversionTransition";

const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

export const useConversionTransition = () => {
  const { peer } = useCircleConnectionState();
  const { isAdminOrOwner } = useMe();
  const [now, setNow] = useState(Date.now);
  const pending = Option.fromNullable(peer).pipe(
    Option.flatMap(pendingConversion),
    Option.filter(() => isAdminOrOwner),
  );
  const nextPhaseIn = Option.getOrUndefined(
    Option.flatMap(pending, ({ endsAt }) => conversionPhaseChangeIn({ endsAt, now })),
  );

  useEffect(() => {
    if (nextPhaseIn === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(nextPhaseIn, MAX_TIMER_DELAY_MS));
    return () => clearTimeout(timer);
  }, [nextPhaseIn]);

  return pending.pipe(
    Option.map(
      (conversion): CurrentConversion => ({
        ...conversion,
        phase: conversionPhase({ endsAt: conversion.endsAt, now }),
      }),
    ),
    Option.filter(({ phase }) => phase !== "closed"),
    Option.getOrUndefined,
  );
};
