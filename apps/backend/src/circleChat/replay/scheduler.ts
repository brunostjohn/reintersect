import type { ReplayOptions } from "#circleChat/replay/types";
import { Effect, Layer } from "effect";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";

export const REAL_STRUCTURING_WARNING =
  "--structurer=real: the worker will run paid frontier placement on every replayed message.";

type StructuringMode = Pick<ReplayOptions, "structurer" | "deferred">;

export const runsRealStructuring = ({ structurer, deferred }: StructuringMode) =>
  structurer === "real" && deferred === "run";

export const replayStructuringLayer = (mode: StructuringMode) =>
  Layer.effect(
    CircleChatStructuringScheduler,
    Effect.map(CircleChatStructuringScheduler, (live) =>
      runsRealStructuring(mode)
        ? live
        : CircleChatStructuringScheduler.of({
            schedule: () => Effect.void,
            steerRun: () => Effect.void,
          }),
    ),
  );
