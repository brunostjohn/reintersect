import type { AgreedJevThresholds } from "#circleChat/agreed/types";
import type { CardTaskRescoreOptions } from "#evals/structuring/types";
import { Array, Option, Schema } from "effect";

export const JEV_PRECISION_FLOOR = 0.9;

export const SWEEP_ROWS_SHOWN = 12;

const AGREED_GRID = [0, 0.3, 0.5, 0.7, 0.8, 0.9];

const PROPOSAL_GRID = [0, 0.3, 0.5, 0.7, 0.8, 0.9];

const PUSHBACK_GRID = [0.3, 0.5, 0.7, 1];

export const JEV_THRESHOLD_GRID: ReadonlyArray<AgreedJevThresholds> = Array.flatMap(
  AGREED_GRID,
  (agreedMin) =>
    Array.flatMap(PROPOSAL_GRID, (proposalMin) =>
      Array.map(PUSHBACK_GRID, (pushbackMax) => ({ agreedMin, proposalMin, pushbackMax })),
    ),
);

export const formatJevThresholds = ({ agreedMin, proposalMin, pushbackMax }: AgreedJevThresholds) =>
  `agreed>=${agreedMin} proposal>=${proposalMin} pushback<=${pushbackMax}`;

export const JevThresholdsSchema = Schema.Struct({
  agreedMin: Schema.Number,
  proposalMin: Schema.Number,
  pushbackMax: Schema.Number,
});

export type JevThresholdOverrides = CardTaskRescoreOptions["thresholds"];

export const resolveJevThresholds = (
  overrides: JevThresholdOverrides,
  base: AgreedJevThresholds,
): AgreedJevThresholds => ({
  agreedMin: Option.getOrElse(overrides.agreedMin, () => base.agreedMin),
  proposalMin: Option.getOrElse(overrides.proposalMin, () => base.proposalMin),
  pushbackMax: Option.getOrElse(overrides.pushbackMax, () => base.pushbackMax),
});
