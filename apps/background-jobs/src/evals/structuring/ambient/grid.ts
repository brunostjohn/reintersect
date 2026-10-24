import type { JevThresholds, ProactiveLevel } from "#circleChat/proactive/types";
import type {
  AmbientLevelProposal,
  AmbientPoint,
  AmbientQuestionScore,
  AmbientScoredWindow,
} from "#evals/structuring/ambient/types";
import { Array, Option, Order, pipe } from "effect";
import { acceptsAmbient } from "#circleChat/ambient/accept";
import { PROACTIVE_LEVEL_POLICY } from "#circleChat/proactive/levels";
import { AMBIENT_LABELS } from "#evals/structuring/ambient/types";
import { confusionOf, precisionOf, recallOf } from "#evals/structuring/lanes/shared";

export const AMBIENT_LOOK_GRID = [0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];

export const AMBIENT_VETO_GRID = [0.1, 0.2, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 1];

export const AMBIENT_MIN_LOOKS = 5;

export const AMBIENT_QUESTION_CUT = 0.5;

export const AMBIENT_LEVELS: ReadonlyArray<ProactiveLevel> = ["low", "medium", "high"];

export const AMBIENT_THRESHOLD_GRID: ReadonlyArray<JevThresholds> = Array.flatMap(
  AMBIENT_LOOK_GRID,
  (look) =>
    Array.flatMap(AMBIENT_VETO_GRID, (handledMax) =>
      Array.map(AMBIENT_VETO_GRID, (socialMax) => ({ look, handledMax, socialMax })),
    ),
);

export const ambientPointAt = (
  rows: ReadonlyArray<AmbientScoredWindow>,
  thresholds: JevThresholds,
): AmbientPoint => ({
  thresholds,
  confusion: confusionOf(
    Array.map(rows, ({ look, answers }) => ({
      expected: look,
      predicted: acceptsAmbient(answers, thresholds),
    })),
  ),
});

const looksOf = ({ confusion }: AmbientPoint) => confusion.tp + confusion.fp;

const precisionValue = ({ confusion }: AmbientPoint) =>
  Option.getOrElse(precisionOf(confusion), () => 0);

const recallValue = ({ confusion }: AmbientPoint) => Option.getOrElse(recallOf(confusion), () => 0);

const meetsTarget = (target: number) => (point: AmbientPoint) =>
  looksOf(point) >= AMBIENT_MIN_LOOKS &&
  Option.exists(precisionOf(point.confusion), (precision) => precision >= target);

const bestFirst = Order.combineAll<AmbientPoint>([
  Order.reverse(Order.mapInput(Order.number, recallValue)),
  Order.reverse(Order.mapInput(Order.number, precisionValue)),
  Order.reverse(Order.mapInput(Order.number, ({ thresholds }: AmbientPoint) => thresholds.look)),
  Order.mapInput(Order.number, ({ thresholds }: AmbientPoint) => thresholds.handledMax),
  Order.mapInput(Order.number, ({ thresholds }: AmbientPoint) => thresholds.socialMax),
]);

export interface OperatingPointOptions {
  readonly rows: ReadonlyArray<AmbientScoredWindow>;
  readonly target: number;
}

export const operatingPoint = ({ rows, target }: OperatingPointOptions) =>
  pipe(
    Array.map(AMBIENT_THRESHOLD_GRID, (thresholds) => ambientPointAt(rows, thresholds)),
    Array.filter(meetsTarget(target)),
    Array.sort(bestFirst),
    Array.head,
  );

export const ambientProposal = (rows: ReadonlyArray<AmbientScoredWindow>) =>
  Array.map(AMBIENT_LEVELS, (level): AmbientLevelProposal => {
    const { lookPrecisionTarget, jevThresholds } = PROACTIVE_LEVEL_POLICY[level];

    return {
      level,
      target: lookPrecisionTarget,
      current: ambientPointAt(rows, jevThresholds),
      proposed: operatingPoint({ rows, target: lookPrecisionTarget }),
    };
  });

export const ambientQuestionScores = (rows: ReadonlyArray<AmbientScoredWindow>) =>
  Array.map(
    AMBIENT_LABELS,
    (label): AmbientQuestionScore => ({
      label,
      confusion: confusionOf(
        Array.map(rows, ({ labels, answers }) => ({
          expected: Array.contains(labels, label),
          predicted: answers[label] >= AMBIENT_QUESTION_CUT,
        })),
      ),
    }),
  );
