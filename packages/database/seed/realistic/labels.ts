import type { PlannedMessage } from "./messages";
import type { LabelOp, PlacementOp } from "./types";
import { Array, HashMap, HashSet, Match, Option, Order, pipe } from "effect";

export type Filing = "pending" | "machine" | "explicit" | "corrected";

export interface Assignment {
  readonly key: Option.Option<string>;
  readonly filing: Filing;
}

export interface LabelState {
  readonly assignments: HashMap.HashMap<string, Assignment>;
  readonly merged: HashMap.HashMap<string, string>;
  readonly createdAt: HashMap.HashMap<string, number>;
}

type TimedOp =
  | { readonly kind: "place"; readonly op: PlacementOp }
  | { readonly kind: "label"; readonly op: LabelOp };

const byTime = Order.mapInput(Order.number, (item: TimedOp) => item.op.atMs);

const followMerges = (state: LabelState, key: string): string =>
  Option.match(HashMap.get(state.merged, key), {
    onNone: () => key,
    onSome: (into) => followMerges(state, into),
  });

const assign = (state: LabelState, [messageId, assignment]: readonly [string, Assignment]) => ({
  ...state,
  assignments: HashMap.set(state.assignments, messageId, assignment),
});

const noteCreated = (
  state: LabelState,
  { key, atMs }: { readonly key: string; readonly atMs: number },
) =>
  HashMap.has(state.createdAt, key)
    ? state
    : { ...state, createdAt: HashMap.set(state.createdAt, key, atMs) };

const corrected = (key: Option.Option<string>): Assignment => ({ key, filing: "corrected" });

const keyOf = (state: LabelState, messageId: string) =>
  pipe(
    HashMap.get(state.assignments, messageId),
    Option.flatMap(({ key }) => key),
  );

const place = (state: LabelState, { messageId, target, atMs }: PlacementOp) => {
  const current = HashMap.get(state.assignments, messageId);
  const locked = Option.exists(
    current,
    ({ filing }) => filing === "explicit" || filing === "corrected",
  );
  const stale = Option.exists(target, (key) => HashMap.has(state.merged, key));

  if (locked || stale) return state;

  const placed = assign(state, [messageId, { key: target, filing: "machine" }]);

  return Option.match(target, {
    onNone: () => placed,
    onSome: (key) => noteCreated(placed, { key, atMs }),
  });
};

const applyLabel =
  (createdAtOf: (messageId: string) => number) => (state: LabelState, op: LabelOp) =>
    Match.value(op).pipe(
      Match.discriminatorsExhaustive("kind")({
        move: ({ messageId, target, atMs }) => {
          const resolved = Option.map(target, (key) => followMerges(state, key));
          const moved = assign(state, [messageId, corrected(resolved)]);

          return Option.match(resolved, {
            onNone: () => moved,
            onSome: (key) => noteCreated(moved, { key, atMs }),
          });
        },
        split: ({ messageId, into, atMs }) =>
          Option.match(keyOf(state, messageId), {
            onNone: () => state,
            onSome: (from) =>
              pipe(
                HashMap.toEntries(state.assignments),
                Array.filter(
                  ([id, { key }]) =>
                    Option.contains(key, from) && createdAtOf(id) >= createdAtOf(messageId),
                ),
                Array.reduce(noteCreated(state, { key: into, atMs }), (next, [id]) =>
                  assign(next, [id, corrected(Option.some(into))]),
                ),
              ),
          }),
        merge: ({ from, into, atMs }) =>
          pipe(
            HashMap.toEntries(state.assignments),
            Array.filter(([, { key }]) => Option.contains(key, from)),
            Array.reduce(
              {
                ...noteCreated(state, { key: into, atMs }),
                merged: HashMap.set(state.merged, from, into),
              },
              (next, [id]) => assign(next, [id, corrected(Option.some(into))]),
            ),
          ),
      }),
    );

interface LabelMessagesOptions {
  readonly messages: ReadonlyArray<PlannedMessage>;
  readonly filedOnSend: ReadonlyArray<string>;
  readonly placements: ReadonlyArray<PlacementOp>;
  readonly labelOps: ReadonlyArray<LabelOp>;
}

export const labelMessages = ({
  messages,
  filedOnSend,
  placements,
  labelOps,
}: LabelMessagesOptions) => {
  const explicit = HashSet.fromIterable(filedOnSend);
  const createdAtById = HashMap.fromIterable(
    Array.map(messages, ({ id, createdAt }) => [id, createdAt] as const),
  );
  const createdAtOf = (messageId: string) =>
    Option.getOrElse(HashMap.get(createdAtById, messageId), () => 0);
  const initial: LabelState = {
    assignments: HashMap.fromIterable(
      Array.map(messages, (message): readonly [string, Assignment] => [
        message.id,
        HashSet.has(explicit, message.id)
          ? { key: Option.some(message.gold), filing: "explicit" as const }
          : { key: Option.none<string>(), filing: "pending" as const },
      ]),
    ),
    merged: HashMap.empty(),
    createdAt: HashMap.empty(),
  };
  const timed = Array.sort(
    [
      ...Array.map(placements, (op): TimedOp => ({ kind: "place", op })),
      ...Array.map(labelOps, (op): TimedOp => ({ kind: "label", op })),
    ],
    byTime,
  );
  const label = applyLabel(createdAtOf);

  return Array.reduce(timed, initial, (state, item) =>
    item.kind === "place" ? place(state, item.op) : label(state, item.op),
  );
};
