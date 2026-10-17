import type { BurstStep } from "./reactionBursts";
import type { VideoMarker } from "./videoMarkers";
import { Array } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { advanceBursts, burstDelayMs, burstVariation } from "./reactionBursts";

const MAX_IN_FLIGHT = 10;

export interface Burst extends ReturnType<typeof burstVariation> {
  readonly key: string;
  readonly emoji: string;
  readonly delayMs: number;
}

interface ReactionBurstsOptions {
  readonly markers: ReadonlyArray<VideoMarker>;
  readonly currentTimeMs: number;
  readonly playing: boolean;
}

export const useReactionBursts = ({ markers, currentTimeMs, playing }: ReactionBurstsOptions) => {
  const step = useRef<BurstStep>({ firedIds: new Set(), previousTimeMs: currentTimeMs });
  const spawned = useRef(0);
  const [bursts, setBursts] = useState<ReadonlyArray<Burst>>([]);
  const remove = useCallback(
    (key: string) => setBursts((current) => Array.filter(current, (burst) => burst.key !== key)),
    [],
  );

  useEffect(() => {
    const result = advanceBursts({ markers, step: step.current, currentTimeMs, playing });
    step.current = result.next;
    if (result.fired.length === 0) return;

    const firedAt = Date.now();
    const base = spawned.current;
    const created = Array.map(
      result.fired,
      (marker, index): Burst => ({
        key: `${marker.id}:${firedAt}`,
        emoji: marker.emoji,
        delayMs: burstDelayMs(index, base + index),
        ...burstVariation(base + index),
      }),
    );

    spawned.current = base + created.length;
    setBursts((current) => Array.takeRight([...current, ...created], MAX_IN_FLIGHT));
  }, [markers, currentTimeMs, playing]);

  return {
    bursts,
    fire: (emoji: string) => {
      const seed = spawned.current;
      spawned.current = seed + 1;
      setBursts((current) =>
        Array.takeRight(
          [
            ...current,
            { key: `fire:${seed}:${Date.now()}`, emoji, delayMs: 0, ...burstVariation(seed) },
          ],
          MAX_IN_FLIGHT,
        ),
      );
    },
    remove,
  };
};
