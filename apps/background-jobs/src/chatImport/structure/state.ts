import { Array, Duration, Option, Schema } from "effect";
import { STRUCTURE_WEEK } from "#chatImport/structure/constants";

export const StructureStateSchema = Schema.Struct({
  version: Schema.Literal(1),
  anchorAtMs: Schema.Number,
  weeks: Schema.Number,
  order: Schema.Array(Schema.String),
  week: Schema.Number,
  queue: Schema.Array(Schema.String),
  phase: Schema.Literal("place", "cards"),
  cards: Schema.Array(Schema.String),
  skips: Schema.Number,
});

export type StructureState = typeof StructureStateSchema.Type;

export const decodeStructureState = Schema.decodeUnknownOption(StructureStateSchema);

export const encodeStructureState = Schema.encodeSync(StructureStateSchema);

export interface InitialStructureStateOptions {
  readonly anchorAtMs: number;
  readonly oldestAtMs: number;
  readonly order: ReadonlyArray<string>;
  readonly maxWeeks: number;
}

export const initialStructureState = ({
  anchorAtMs,
  oldestAtMs,
  order,
  maxWeeks,
}: InitialStructureStateOptions): StructureState => ({
  version: 1,
  anchorAtMs,
  weeks: Math.min(
    maxWeeks,
    Math.max(1, Math.ceil((anchorAtMs - oldestAtMs + 1) / Duration.toMillis(STRUCTURE_WEEK))),
  ),
  order,
  week: 0,
  queue: order,
  phase: "place",
  cards: [],
  skips: 0,
});

export const isStructureFinished = ({ week, weeks }: StructureState) => week >= weeks;

export const currentCircle = (state: StructureState) =>
  Option.filter(Array.head(state.queue), () => !isStructureFinished(state));

export const weekWindow = ({ anchorAtMs, week }: StructureState) => {
  const weekMs = Duration.toMillis(STRUCTURE_WEEK);

  return {
    after: new Date(anchorAtMs - (week + 1) * weekMs),
    through: new Date(anchorAtMs - week * weekMs),
  };
};

export const finishCircle = (state: StructureState): StructureState => {
  const queue = Array.drop(state.queue, 1);
  const rest = { ...state, phase: "place" as const, cards: [], skips: 0 };

  return Array.isNonEmptyReadonlyArray(queue)
    ? { ...rest, queue }
    : { ...rest, week: state.week + 1, queue: state.order };
};

export const deferCircle = (state: StructureState): StructureState => ({
  ...state,
  queue: [...Array.drop(state.queue, 1), ...Array.take(state.queue, 1)],
  skips: state.skips + 1,
});

export const dropCircle = (state: StructureState, teamId: string): StructureState => {
  const order = Array.filter(state.order, (id) => id !== teamId);
  const queue = Array.filter(state.queue, (id) => id !== teamId);
  const rest = { ...state, order, phase: "place" as const, cards: [], skips: 0 };

  return Array.isNonEmptyReadonlyArray(queue) || !Array.isNonEmptyReadonlyArray(order)
    ? { ...rest, queue, weeks: Array.isNonEmptyReadonlyArray(order) ? state.weeks : state.week }
    : { ...rest, week: state.week + 1, queue: order };
};

export const everyCircleDeferred = ({ queue, skips }: StructureState) => skips >= queue.length;

export const withTouchedCards = (
  state: StructureState,
  postIds: ReadonlyArray<string>,
): StructureState => ({ ...state, skips: 0, cards: Array.dedupe([...state.cards, ...postIds]) });

export const toCardsPhase = (state: StructureState): StructureState => ({
  ...state,
  phase: "cards",
  skips: 0,
});

export const withoutCards = (
  state: StructureState,
  postIds: ReadonlyArray<string>,
): StructureState => ({
  ...state,
  cards: Array.filter(state.cards, (id) => !Array.contains(postIds, id)),
});
