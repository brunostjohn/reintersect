import type { StructureCircle, StructureState } from "#chatImport/structure/state";
import type { LaneOutcome, LaneResult, LaneRun, StepProgress } from "#chatImport/structure/types";
import { Array, Duration, Match, Option } from "effect";
import {
  STRUCTURE_BACKOFF,
  STRUCTURE_FAILED_STEP_DELAY,
  STRUCTURE_OUTAGE_LANES,
  STRUCTURE_OUTAGE_MAX_HOLDS,
} from "#chatImport/structure/constants";
import {
  afterCircleCards,
  cardsOf,
  deferCircle,
  dropCircle,
  findCircle,
  nextWeek,
  withCircle,
  withoutCards,
  withTouchedCards,
  withWakes,
} from "#chatImport/structure/state";

export const laneResult = (
  circle: StructureCircle,
  outcomes: ReadonlyArray<LaneOutcome>,
): LaneResult => ({ circle, outcomes, costUsd: 0, messages: 0, conversations: 0 });

export const withOutcome = (result: LaneResult, outcome: LaneOutcome): LaneResult => ({
  ...result,
  outcomes: [...result.outcomes, outcome],
});

const recovered = (circle: StructureCircle): StructureCircle => ({ ...circle, failures: 0 });

const nextBatch = (circle: StructureCircle): StructureCircle => ({
  ...circle,
  batch: circle.batch + 1,
  failures: 0,
});

interface CircleOutcome {
  readonly teamId: string;
  readonly outcome: LaneOutcome;
}

const applyOutcome = (state: StructureState, { teamId, outcome }: CircleOutcome) =>
  Option.match(findCircle(state, teamId), {
    onNone: () => state,
    onSome: (circle) =>
      Match.value(outcome).pipe(
        Match.tags({
          Deferred: () => deferCircle(state, teamId),
          Closed: () => dropCircle(state, teamId),
          WeekDone: () =>
            Array.isNonEmptyReadonlyArray(cardsOf(state, teamId))
              ? withCircle(state, { ...recovered(circle), phase: "cards" })
              : nextWeek(state, recovered(circle)),
          Placed: ({ touchedPostIds }) =>
            withCircle(
              withTouchedCards(
                state,
                Array.map(touchedPostIds, (postId) => ({ teamId, postId })),
              ),
              nextBatch(circle),
            ),
          Refreshed: ({ done, settled }) =>
            afterCircleCards(withWakes(withoutCards(state, done), settled), recovered(circle)),
          Retrying: ({ failures }) => withCircle(state, { ...circle, failures }),
          Stalled: () => state,
          Held: () => state,
          Abandoned: ({ dropped }) =>
            circle.phase === "cards"
              ? afterCircleCards(withoutCards(state, dropped), nextBatch(circle))
              : withCircle(state, nextBatch(circle)),
        }),
        Match.exhaustive,
      ),
  });

const applyLane = (state: StructureState, { circle, outcomes }: LaneResult) =>
  Array.reduce(outcomes, state, (current, outcome) =>
    applyOutcome(current, { teamId: circle.teamId, outcome }),
  );

const didWork = ({ _tag }: LaneOutcome) => _tag === "Placed" || _tag === "Refreshed";

const movedOn = (outcome: LaneOutcome) => didWork(outcome) || outcome._tag === "WeekDone";

const fellBack = ({ _tag }: LaneOutcome) =>
  _tag === "Retrying" || _tag === "Abandoned" || _tag === "Stalled" || _tag === "Held";

const triedWork = ({ result, failure }: LaneRun) =>
  Option.isSome(failure) || Array.some(result.outcomes, didWork);

const failedOutright = ({ result, failure }: LaneRun) =>
  Option.isSome(failure) && !Array.some(result.outcomes, didWork);

const isOutage = (runs: ReadonlyArray<LaneRun>) => {
  const tried = Array.filter(runs, triedWork);

  return tried.length >= STRUCTURE_OUTAGE_LANES && Array.every(tried, failedOutright);
};

export const holdsForOutage = ({ outageHolds }: StructureState, runs: ReadonlyArray<LaneRun>) =>
  outageHolds < STRUCTURE_OUTAGE_MAX_HOLDS && isOutage(runs);

const outageHoldsAfter = (holds: number, outcomes: ReadonlyArray<LaneOutcome>) => {
  if (Array.some(outcomes, movedOn)) return 0;

  return Array.some(outcomes, ({ _tag }) => _tag === "Held") ? holds + 1 : holds;
};

const delayAfter = (outcomes: ReadonlyArray<LaneOutcome>) => {
  if (Array.some(outcomes, movedOn)) return 0;

  return Duration.toMillis(
    Array.some(outcomes, fellBack) ? STRUCTURE_FAILED_STEP_DELAY : STRUCTURE_BACKOFF,
  );
};

const sumOf = (results: ReadonlyArray<LaneResult>, count: (result: LaneResult) => number) =>
  Array.reduce(results, 0, (total, result) => total + count(result));

export const mergeLanes = (
  state: StructureState,
  results: ReadonlyArray<LaneResult>,
): StepProgress => {
  const outcomes = Array.flatMap(results, (result) => result.outcomes);

  return {
    state: {
      ...Array.reduce(results, state, applyLane),
      outageHolds: outageHoldsAfter(state.outageHolds, outcomes),
    },
    costUsd: sumOf(results, ({ costUsd }) => costUsd),
    messages: sumOf(results, ({ messages }) => messages),
    conversations: sumOf(results, ({ conversations }) => conversations),
    delayMs: delayAfter(outcomes),
  };
};
