import type { TTL } from "@reintersect/database/zero";
import type { useZero } from "@reintersect/database/zero/react";

export type Zero = ReturnType<typeof useZero>;

export interface PreloadHandle {
  readonly cleanup: () => void;
  readonly complete?: Promise<unknown>;
}

export type PrefetchPriority = "intent" | "visible" | "likely" | "background";

export interface PrefetchJob {
  readonly key: string;
  readonly priority: PrefetchPriority;
  readonly run: (zero: Zero) => ReadonlyArray<PreloadHandle>;
}

export type PrefetchRelease = () => void;

export const PREFETCH_TTL = {
  intent: "2m",
  visible: "2m",
  likely: "5m",
  background: "5m",
} as const satisfies Record<PrefetchPriority, TTL>;
