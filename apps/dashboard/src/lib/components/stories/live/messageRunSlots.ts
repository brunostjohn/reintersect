import { Array, Duration, Option } from "effect";

export const STORY_RUN_GROUP_WINDOW = Duration.minutes(5);

export interface StoryRunGroupable {
  readonly createdAt: number;
  readonly author: { readonly actorId: string };
}

export type StoryRunSlot<Row> =
  | { readonly kind: "message"; readonly id: string; readonly row: Row }
  | { readonly kind: "deleted"; readonly id: string }
  | { readonly kind: "pending"; readonly id: string };

interface StoryRunSlotsOptions<Row> {
  readonly messageIds: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<Row>;
  readonly idOf: (row: Row) => string;
  readonly complete: boolean;
}

export const storyRunSlots = <Row>({
  messageIds,
  rows,
  idOf,
  complete,
}: StoryRunSlotsOptions<Row>) =>
  Array.map(
    Array.dedupe(messageIds),
    (id): StoryRunSlot<Row> =>
      Option.match(
        Array.findFirst(rows, (row) => idOf(row) === id),
        {
          onSome: (row) => ({ kind: "message", id, row }),
          onNone: () => (complete ? { kind: "deleted", id } : { kind: "pending", id }),
        },
      ),
  );

export const storyRunSettled = <Row>(slots: ReadonlyArray<StoryRunSlot<Row>>) =>
  Array.every(slots, ({ kind }) => kind !== "pending");

export const storyRunMessages = <Row>(slots: ReadonlyArray<StoryRunSlot<Row>>) =>
  Array.filterMap(slots, (slot) =>
    slot.kind === "message" ? Option.some({ id: slot.id, row: slot.row }) : Option.none(),
  );

export const storyRunGone = <Row>(slots: ReadonlyArray<StoryRunSlot<Row>>) =>
  storyRunSettled(slots) && storyRunMessages(slots).length === 0;

export const storyRunGrouped = <Row extends StoryRunGroupable>(
  previous: Row | undefined,
  current: Row,
) =>
  previous !== undefined &&
  previous.author.actorId === current.author.actorId &&
  current.createdAt - previous.createdAt < Duration.toMillis(STORY_RUN_GROUP_WINDOW);
