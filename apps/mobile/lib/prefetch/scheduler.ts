import { Duration } from "effect";
import { PrefetchScheduler } from "./schedulerCore";
import { logPrefetchEvent, PREFETCH_LOG_ENABLED } from "./schedulerLog";

export type {
  PrefetchJob,
  PrefetchPriority,
  PrefetchRelease,
  PreloadHandle,
  Zero,
} from "./types";
export { PREFETCH_TTL } from "./types";

export const PREFETCH_LIMITS = {
  waveSize: 2,
  waveGapMs: 250,
  maxInFlight: 4,
  maxHeld: 120,
  releaseGraceMs: Duration.toMillis(Duration.seconds(2)),
  inFlightTimeoutMs: Duration.toMillis(Duration.seconds(5)),
  intentHoldMs: Duration.toMillis(Duration.seconds(15)),
} as const;

const NAVIGATION_TRANSITION_MS = 500;
const NAVIGATION_SETTLE_MS = 300;
const SCROLL_REST_MS = 200;

export const prefetchScheduler = new PrefetchScheduler({
  limits: PREFETCH_LIMITS,
  startupGate: true,
  log: PREFETCH_LOG_ENABLED ? logPrefetchEvent : undefined,
});

export const notePrefetchScroll = () => prefetchScheduler.markActive(SCROLL_REST_MS, "scroll");

export const notePrefetchNavigation = () =>
  prefetchScheduler.markActive(NAVIGATION_TRANSITION_MS + NAVIGATION_SETTLE_MS, "navigation");
