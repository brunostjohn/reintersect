import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { WeightGroup, WeightOverride } from "#evals/structuring/assign/overrides";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { exactMatchScore, shenFScore } from "@reintersect/chat-structuring/metrics";
import {
  DEFAULT_SCORER_THRESHOLDS,
  DEFAULT_SCORER_WEIGHTS,
  type ScorerThresholds,
} from "@reintersect/chat-structuring/scorer";
import {
  CASCADE_SIMULATION,
  cascadePlacer,
  simulate,
} from "@reintersect/chat-structuring/simulate";
import { Array, Clock, Console, Effect, HashMap, Match, Option, Order } from "effect";
import { offlineModels } from "#evals/structuring/assign/offline";
import { applyOverrides } from "#evals/structuring/assign/overrides";
import {
  clusteringPair,
  escalationOf,
  messageOutcomes,
  smalltalkScore,
} from "#evals/structuring/assign/score";

export const SMALLTALK_PRECISION_FLOOR = 0.9;

const INFEASIBLE_PENALTY = 1000;

export interface WeightKnob {
  readonly _tag: "Weight";
  readonly group: WeightGroup;
  readonly feature: string;
  readonly values: ReadonlyArray<number>;
}

export interface ThresholdKnob {
  readonly _tag: "Threshold";
  readonly key: "accept" | "margin";
  readonly values: ReadonlyArray<number>;
}

export type Knob = WeightKnob | ThresholdKnob;

const weight = (knob: Omit<WeightKnob, "_tag">): Knob => ({ _tag: "Weight", ...knob });

export const LOOSEST_THRESHOLDS: ScorerThresholds = { accept: 0.3, margin: 0.05, provisional: 0.5 };

export const CLOSED_LOOP_KNOBS: ReadonlyArray<Knob> = [
  weight({ group: "new", feature: "bias", values: [-1.5, -0.5, 0.5, 1.5, 2.5] }),
  weight({ group: "new", feature: "maxSim", values: [-1, -3, -5, -8] }),
  weight({ group: "card", feature: "simCard", values: [1.5, 3, 5, 8] }),
  weight({ group: "card", feature: "recency", values: [0.5, 1.5, 2.5] }),
  weight({ group: "card", feature: "turnTaking", values: [0, 0.6, 1.25, 2] }),
  weight({ group: "card", feature: "sameAuthorPrev", values: [0.5, 1.5, 3] }),
  weight({ group: "inBatch", feature: "bias", values: [-2.5, -1.5, -0.5] }),
  { _tag: "Threshold", key: "accept", values: [0.3, 0.4, 0.5, 0.6, 0.75] },
  { _tag: "Threshold", key: "margin", values: [0.05, 0.15, 0.25] },
];

export interface LoopConfig {
  readonly overrides: ReadonlyArray<WeightOverride>;
  readonly thresholds: ScorerThresholds;
}

export interface LoopMetrics {
  readonly exactMatchF1: number;
  readonly shenF: number;
  readonly escalation: number;
  readonly smalltalkPrecision: number;
  readonly smalltalkGold: number;
  readonly feasible: boolean;
  readonly objective: number;
}

export interface Evaluated {
  readonly config: LoopConfig;
  readonly metrics: LoopMetrics;
}

interface SearchState {
  readonly best: Evaluated;
  readonly trace: ReadonlyArray<Evaluated>;
  readonly cache: HashMap.HashMap<string, Evaluated>;
}

const byOverride = Order.combine(
  Order.mapInput(Order.string, ({ group }: WeightOverride) => group),
  Order.mapInput(Order.string, ({ feature }: WeightOverride) => feature),
);

const configKey = ({ overrides, thresholds }: LoopConfig) =>
  JSON.stringify({ overrides: Array.sort(overrides, byOverride), thresholds });

export interface ClosedLoopOptions {
  readonly scripts: ReadonlyArray<ChatScript>;
  readonly maxEscalation: number;
  readonly sweeps: number;
}

const withOverride = (overrides: ReadonlyArray<WeightOverride>, next: WeightOverride) => [
  ...Array.filter(
    overrides,
    (override) => override.group !== next.group || override.feature !== next.feature,
  ),
  next,
];

const defaultOf = ({ group, feature }: WeightKnob) => {
  const vector: Readonly<Record<string, number>> = DEFAULT_SCORER_WEIGHTS[group];

  return vector[feature] ?? Number.NaN;
};

const activeValue = (config: LoopConfig, knob: Knob) =>
  Match.value(knob).pipe(
    Match.tagsExhaustive({
      Threshold: ({ key }) => config.thresholds[key],
      Weight: (weightKnob) =>
        Option.getOrElse(
          Option.map(
            Array.findLast(
              config.overrides,
              (override) =>
                override.group === weightKnob.group && override.feature === weightKnob.feature,
            ),
            ({ value }) => value,
          ),
          () => defaultOf(weightKnob),
        ),
    }),
  );

const withValue = (config: LoopConfig, knob: Knob) => (value: number) =>
  Match.value(knob).pipe(
    Match.tagsExhaustive({
      Threshold: ({ key }): LoopConfig => ({
        ...config,
        thresholds:
          key === "accept"
            ? { ...config.thresholds, accept: value }
            : { ...config.thresholds, margin: value },
      }),
      Weight: ({ group, feature }): LoopConfig => ({
        ...config,
        overrides: withOverride(config.overrides, { group, feature, value }),
      }),
    }),
  );

export const runClosedLoop = Effect.fn("evals.structuring.closedLoop")(function* ({
  scripts,
  maxEscalation,
  sweeps,
}: ClosedLoopOptions) {
  const models = offlineModels(scripts);
  const smalltalkGold = Array.reduce(scripts, 0, (sum, script) =>
    Array.reduce(script.events, sum, (count, event) =>
      event.kind === "message" && event.gold === SMALLTALK ? count + 1 : count,
    ),
  );

  const evaluate = (config: LoopConfig) =>
    Effect.gen(function* () {
      const startedAt = yield* Clock.currentTimeMillis;
      const place = cascadePlacer({
        similarity: models.similarity,
        weights: applyOverrides(DEFAULT_SCORER_WEIGHTS, config.overrides),
        thresholds: config.thresholds,
      });
      const outcomes = yield* Effect.forEach(scripts, (script) =>
        Effect.map(
          simulate({ script, place, retrieve: models.retrieve, config: CASCADE_SIMULATION }),
          (result) => messageOutcomes(script, result),
        ),
      );
      const pooled = Array.flatten(outcomes);
      const pair = clusteringPair(pooled);
      const exactMatchF1 = exactMatchScore({ ...pair, singletons: "exclude" }).f1;
      const shenF = shenFScore(pair);
      const escalation = escalationOf(pooled);
      const smalltalkPrecision = smalltalkScore(pooled).precision;
      const feasible =
        escalation <= maxEscalation &&
        (smalltalkGold === 0 || smalltalkPrecision >= SMALLTALK_PRECISION_FLOOR);
      const metrics: LoopMetrics = {
        exactMatchF1,
        shenF,
        escalation,
        smalltalkPrecision,
        smalltalkGold,
        feasible,
        objective: exactMatchF1 + shenF / 100 - (feasible ? 0 : INFEASIBLE_PENALTY),
      };
      const finishedAt = yield* Clock.currentTimeMillis;

      yield* Console.error(
        `closed loop: ${JSON.stringify(config)} -> EM-F1 ${metrics.exactMatchF1.toFixed(2)}, Shen-F ${metrics.shenF.toFixed(2)}, escalation ${metrics.escalation.toFixed(3)} (${((finishedAt - startedAt) / 1000).toFixed(1)}s)`,
      );

      return { config, metrics };
    });

  const loosest = (thresholds: ScorerThresholds) =>
    thresholds.accept === LOOSEST_THRESHOLDS.accept &&
    thresholds.margin === LOOSEST_THRESHOLDS.margin;

  const visit = (state: SearchState, config: LoopConfig) =>
    Option.match(HashMap.get(state.cache, configKey(config)), {
      onSome: (evaluated) => Effect.succeed({ state, evaluated }),
      onNone: () =>
        Effect.map(evaluate(config), (evaluated) => ({
          evaluated,
          state: {
            best:
              evaluated.metrics.objective > state.best.metrics.objective ? evaluated : state.best,
            trace: [...state.trace, evaluated],
            cache: HashMap.set(state.cache, configKey(config), evaluated),
          },
        })),
    });

  const tryConfig = (state: SearchState, config: LoopConfig) =>
    Effect.flatMap(visit(state, config), ({ state: next, evaluated }) =>
      evaluated.metrics.escalation <= maxEscalation || loosest(config.thresholds)
        ? Effect.succeed(next)
        : Effect.map(
            visit(next, { ...config, thresholds: LOOSEST_THRESHOLDS }),
            ({ state: repaired }) => repaired,
          ),
    );

  const baselineConfig = { overrides: [], thresholds: DEFAULT_SCORER_THRESHOLDS };
  const baseline = yield* evaluate(baselineConfig);
  const steps = Array.flatMap(Array.range(1, sweeps), () => CLOSED_LOOP_KNOBS);
  const initial: SearchState = {
    best: baseline,
    trace: [baseline],
    cache: HashMap.make([configKey(baselineConfig), baseline]),
  };
  const searched = yield* Effect.reduce(steps, initial, (state, knob) =>
    Effect.reduce(
      Array.filter(knob.values, (value) => value !== activeValue(state.best.config, knob)),
      state,
      (inner, value) => tryConfig(inner, withValue(inner.best.config, knob)(value)),
    ),
  );

  return { baseline, best: searched.best, trace: searched.trace, smalltalkGold };
});
