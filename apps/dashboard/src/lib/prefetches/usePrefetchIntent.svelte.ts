import type { TTL } from "@reintersect/database/zero";
import {
  PrefetchIntentLeases,
  usePrefetchIntent as usePointerIntent,
} from "@reintersect/ui/usePrefetchIntent";

export const INTENT_PREFETCH_TTL = "2m" satisfies TTL;

export const PREFETCH_INTENT_REST_MS = 150;

export const INTENT_PREFETCH_BUDGET = 2;

export const intentLeases = new PrefetchIntentLeases(INTENT_PREFETCH_BUDGET);

export const usePrefetchIntent = (onIntent?: () => void) =>
  usePointerIntent({ onIntent, restMs: PREFETCH_INTENT_REST_MS, budget: intentLeases });
