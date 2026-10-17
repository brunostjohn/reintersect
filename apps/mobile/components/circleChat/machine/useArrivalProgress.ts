import type { ArrivalLedger } from "./machineArrivals";
import { useLayoutEffect, useRef } from "react";
import {
  cancelAnimation,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { CHIP_REDUCED_MS, MACHINE_EASE } from "./machineMotion";

interface ArrivalProgressOptions {
  readonly ledger: ArrivalLedger;
  readonly arrivalKey: string;
  readonly durationMs: number;
}

export const useArrivalProgress = ({ ledger, arrivalKey, durationMs }: ArrivalProgressOptions) => {
  const reduceMotion = useReducedMotion();
  const arriving = ledger.pending(arrivalKey, Date.now()) !== null;
  const progress = useSharedValue(arriving ? 0 : 1);
  const unsettled = useRef(arriving);

  useLayoutEffect(() => {
    const now = Date.now();
    const startAt = ledger.claim(arrivalKey, now);

    if (startAt === null) {
      if (!unsettled.current) return;

      unsettled.current = false;
      cancelAnimation(progress);
      progress.set(1);
      return;
    }

    unsettled.current = true;
    cancelAnimation(progress);
    progress.set(0);
    progress.set(
      reduceMotion
        ? withTiming(1, { duration: CHIP_REDUCED_MS, easing: MACHINE_EASE })
        : withDelay(
            Math.max(0, startAt - now),
            withTiming(1, { duration: durationMs, easing: MACHINE_EASE }),
          ),
    );
  }, [arrivalKey, durationMs, ledger, progress, reduceMotion]);

  return { progress, reduceMotion };
};
