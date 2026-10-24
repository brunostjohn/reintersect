import type { LaneRescoreOptions, LaneRunOptions, LaneSuite } from "#evals/structuring/lanes/types";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Match } from "effect";
import {
  estimateAmbientRun,
  runAmbientDryRun,
  runAmbientGrid,
  runAmbientPaid,
} from "#evals/structuring/ambient/run";
import {
  estimateOverlapRun,
  rescoreOverlapRun,
  runOverlapDryRun,
  runOverlapPaid,
} from "#evals/structuring/overlap/run";

export const laneDryRun = (suite: LaneSuite) =>
  Match.value(suite).pipe(
    Match.when("ambient", () => runAmbientDryRun),
    Match.when("overlap", () => runOverlapDryRun),
    Match.exhaustive,
  );

export const laneEstimate = (suite: LaneSuite) =>
  Match.value(suite).pipe(
    Match.when("ambient", () => estimateAmbientRun),
    Match.when("overlap", () => estimateOverlapRun),
    Match.exhaustive,
  );

export const laneRescore = (suite: LaneSuite, options: LaneRescoreOptions) =>
  Match.value(suite).pipe(
    Match.when("ambient", () => runAmbientGrid(options)),
    Match.when("overlap", () => rescoreOverlapRun(options)),
    Match.exhaustive,
  );

export const lanePaidRun = (suite: LaneSuite, options: LaneRunOptions) =>
  Match.value(suite).pipe(
    Match.when("ambient", () =>
      runAmbientPaid(options).pipe(Effect.asVoid, Effect.provide(TypeSafe.Default)),
    ),
    Match.when("overlap", () => runOverlapPaid(options).pipe(Effect.asVoid)),
    Match.exhaustive,
  );
