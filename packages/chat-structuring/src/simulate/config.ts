import type { SimulationConfig } from "./types.ts";
import { Duration } from "effect";
import { LINK_BATCH_MAX_COUNT, LINK_BATCH_MAX_WAIT, LINK_BATCH_QUIET } from "#window/index";

const SHARED = {
  batch: {
    quietPeriod: Duration.seconds(20),
    maximumDuration: Duration.seconds(45),
    maximumCount: 10,
  },
  recheckDelay: Duration.seconds(50),
  freezeAfter: Duration.minutes(10),
  liveWindow: Duration.hours(2),
  hysteresisMargin: 0.15,
  hysteresisMinimum: 0.6,
  streamWindow: 40,
  lookahead: 20,
  maxTargets: 10,
} as const;

export const CASCADE_SIMULATION: SimulationConfig = {
  ...SHARED,
  place: { _tag: "LinkBatch" },
};

export const FRONTIER_SIMULATION: SimulationConfig = {
  ...SHARED,
  place: {
    _tag: "QuietWindow",
    window: { quietPeriod: Duration.seconds(2), maximumDuration: Duration.seconds(6) },
  },
};

export const FRONTIER_PRODUCTION_SIMULATION: SimulationConfig = {
  ...SHARED,
  place: {
    _tag: "QuietWindow",
    window: {
      quietPeriod: LINK_BATCH_QUIET,
      maximumDuration: LINK_BATCH_MAX_WAIT,
      maximumCount: LINK_BATCH_MAX_COUNT,
    },
  },
};
