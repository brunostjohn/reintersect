import type { PreloadHandle } from "@/components/circleChat/circleChatPreload";
import { useZero } from "@reintersect/database/zero/react";
import { Array, Duration } from "effect";
import { useCallback, useEffect, useRef } from "react";
import { circleViewPreloadWaves } from "./circleViewQueries";

const WAVE_GAP_MS = 250;
const IDLE_TIMEOUT_MS = Duration.toMillis(Duration.seconds(2));

type Zero = ReturnType<typeof useZero>;

interface Held {
  readonly zero: Zero;
  readonly teamId: string;
  readonly handles: PreloadHandle[];
  readonly timers: ReturnType<typeof setTimeout>[];
}

export interface CircleViewPreloadsOptions {
  readonly teamId: string;
  readonly armed: boolean;
}

const release = ({ handles, timers }: Held) => {
  for (const timer of timers) clearTimeout(timer);
  for (const { cleanup } of handles) cleanup();
};

export const useCircleViewPreloads = ({ teamId, armed }: CircleViewPreloadsOptions) => {
  const zero = useZero();
  const held = useRef<Held | null>(null);

  const preloadViews = useCallback(() => {
    const { current } = held;

    if (current !== null && current.zero === zero && current.teamId === teamId) return;
    if (current !== null) release(current);

    const next: Held = { zero, teamId, handles: [], timers: [] };

    held.current = next;
    Array.forEach(circleViewPreloadWaves(teamId), (wave, index) => {
      const start = () => {
        for (const preload of wave) next.handles.push(preload(zero));
      };

      if (index === 0) start();
      else next.timers.push(setTimeout(start, index * WAVE_GAP_MS));
    });
  }, [zero, teamId]);

  useEffect(
    () => () => {
      const { current } = held;

      if (current?.zero !== zero || current.teamId !== teamId) return;

      release(current);
      held.current = null;
    },
    [zero, teamId],
  );

  useEffect(() => {
    if (!armed) return;

    const request = globalThis.requestIdleCallback;

    if (request === undefined) {
      const timer = setTimeout(preloadViews, IDLE_TIMEOUT_MS);

      return () => clearTimeout(timer);
    }

    const handle = request(preloadViews, { timeout: IDLE_TIMEOUT_MS });

    return () => globalThis.cancelIdleCallback(handle);
  }, [armed, preloadViews]);

  return preloadViews;
};
