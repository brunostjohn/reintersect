import { Array, Duration, Option, Order, Schema } from "effect";
import {
  STRUCTURE_CARDS_PER_STEP,
  STRUCTURE_CIRCLE_LANES,
  STRUCTURE_WEEK,
} from "#chatImport/structure/constants";

const StructureCardSchema = Schema.Struct({ teamId: Schema.String, postId: Schema.String });

const StructureWakeSchema = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
  atMs: Schema.Number,
});

const StructureCircleSchema = Schema.Struct({
  teamId: Schema.String,
  week: Schema.Number,
  phase: Schema.Literal("place", "cards"),
  batch: Schema.Number,
  failures: Schema.Number,
});

export const StructureStateSchema = Schema.Struct({
  version: Schema.Literal(2),
  anchorAtMs: Schema.Number,
  weeks: Schema.Number,
  circles: Schema.Array(StructureCircleSchema),
  cards: Schema.Array(StructureCardSchema),
  wakes: Schema.Array(StructureWakeSchema),
  outageHolds: Schema.Number,
});

export type StructureState = typeof StructureStateSchema.Type;

export type StructureCircle = typeof StructureCircleSchema.Type;

export type StructureCard = typeof StructureCardSchema.Type;

export type StructureWake = typeof StructureWakeSchema.Type;

export const decodeStructureState = Schema.decodeUnknownOption(StructureStateSchema);

export const encodeStructureState = Schema.encodeSync(StructureStateSchema);

export interface InitialStructureStateOptions {
  readonly anchorAtMs: number;
  readonly oldestAtMs: number;
  readonly order: ReadonlyArray<string>;
  readonly maxWeeks: number;
  readonly cards: ReadonlyArray<StructureCard>;
}

export const initialStructureState = ({
  anchorAtMs,
  oldestAtMs,
  order,
  maxWeeks,
  cards,
}: InitialStructureStateOptions): StructureState => ({
  version: 2,
  anchorAtMs,
  weeks: Math.min(
    maxWeeks,
    Math.max(1, Math.ceil((anchorAtMs - oldestAtMs + 1) / Duration.toMillis(STRUCTURE_WEEK))),
  ),
  circles: Array.map(
    order,
    (teamId): StructureCircle => ({ teamId, week: 0, phase: "place", batch: 0, failures: 0 }),
  ),
  cards,
  wakes: [],
  outageHolds: 0,
});

export const circleIds = ({ circles }: StructureState) =>
  Array.map(circles, ({ teamId }) => teamId);

export const findCircle = ({ circles }: StructureState, teamId: string) =>
  Array.findFirst(circles, (circle) => circle.teamId === teamId);

export const activeCircles = ({ circles, weeks }: StructureState) =>
  Array.take(
    Array.filter(circles, ({ week }) => week < weeks),
    STRUCTURE_CIRCLE_LANES,
  );

export interface WeekWindowOptions {
  readonly anchorAtMs: number;
  readonly week: number;
}

export const weekWindow = ({ anchorAtMs, week }: WeekWindowOptions) => {
  const weekMs = Duration.toMillis(STRUCTURE_WEEK);

  return {
    after: new Date(anchorAtMs - (week + 1) * weekMs),
    through: new Date(anchorAtMs - week * weekMs),
  };
};

export const cardsOf = ({ cards }: StructureState, teamId: string) =>
  Array.filterMap(cards, (card) => Option.liftPredicate(card.postId, () => card.teamId === teamId));

export const cardBatch = (state: StructureState, teamId: string) =>
  Array.map(Array.take(cardsOf(state, teamId), STRUCTURE_CARDS_PER_STEP), (postId) => ({
    teamId,
    postId,
  }));

const otherCircles = <A extends { readonly teamId: string }>(
  rows: ReadonlyArray<A>,
  teamId: string,
) => Array.filter(rows, (row) => row.teamId !== teamId);

export const withCircle = (state: StructureState, next: StructureCircle): StructureState => ({
  ...state,
  circles: Array.map(state.circles, (circle) => (circle.teamId === next.teamId ? next : circle)),
});

export const nextWeek = (state: StructureState, circle: StructureCircle) =>
  withCircle(
    { ...state, cards: otherCircles(state.cards, circle.teamId) },
    { ...circle, week: circle.week + 1, phase: "place" },
  );

export const afterCircleCards = (state: StructureState, circle: StructureCircle) =>
  Array.isNonEmptyReadonlyArray(cardsOf(state, circle.teamId))
    ? withCircle(state, circle)
    : nextWeek(state, circle);

export const deferCircle = (state: StructureState, teamId: string): StructureState => ({
  ...state,
  circles: [
    ...otherCircles(state.circles, teamId),
    ...Array.filter(state.circles, (circle) => circle.teamId === teamId),
  ],
});

export const dropCircle = (state: StructureState, teamId: string): StructureState => ({
  ...state,
  circles: otherCircles(state.circles, teamId),
  cards: otherCircles(state.cards, teamId),
  wakes: otherCircles(state.wakes, teamId),
});

const sameCard = (left: StructureCard, right: StructureCard) =>
  left.teamId === right.teamId && left.postId === right.postId;

export const withTouchedCards = (
  state: StructureState,
  touched: ReadonlyArray<StructureCard>,
): StructureState => ({
  ...state,
  cards: Array.dedupeWith([...state.cards, ...touched], sameCard),
});

export const withoutCards = (
  state: StructureState,
  done: ReadonlyArray<StructureCard>,
): StructureState => ({
  ...state,
  cards: Array.filter(state.cards, (card) => !Array.some(done, (other) => sameCard(card, other))),
});

export interface SettledCard extends StructureCard {
  readonly wakeAtMs: Option.Option<number>;
}

export const withWakes = (
  state: StructureState,
  settled: ReadonlyArray<SettledCard>,
): StructureState => ({
  ...state,
  wakes: [
    ...Array.filter(state.wakes, (wake) => !Array.some(settled, (card) => sameCard(wake, card))),
    ...Array.filterMap(settled, ({ teamId, postId, wakeAtMs }) =>
      Option.map(wakeAtMs, (atMs): StructureWake => ({ teamId, postId, atMs })),
    ),
  ],
});

const byWakeTime = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: StructureWake) => atMs),
  Order.mapInput(Order.string, ({ postId }: StructureWake) => postId),
);

export const wakeBatch = ({ wakes }: StructureState) =>
  Array.take(Array.sort(wakes, byWakeTime), STRUCTURE_CARDS_PER_STEP);

export const withoutWakes = (
  state: StructureState,
  done: ReadonlyArray<StructureWake>,
): StructureState => ({
  ...state,
  wakes: Array.filter(state.wakes, (wake) => !Array.some(done, (other) => sameCard(wake, other))),
});
