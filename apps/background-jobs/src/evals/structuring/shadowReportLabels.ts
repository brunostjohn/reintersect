import type { PlacementLogRole, ShadowPlacementRow } from "#evals/structuring/types";
import { newConversationKey, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Option, Order, pipe } from "effect";

const UNLABELLED_OUTCOMES: ReadonlyArray<string> = [
  "failed",
  "unavailable",
  "skipped_explicit",
  "skipped_person",
];

const NEW_LABEL_MARK = "/new:";

export const isStructurerRow = ({ source }: ShadowPlacementRow) => source === "structurer";

export const isPersonRow = ({ source }: ShadowPlacementRow) => source === "person";

export const isAttempt = ({ provider, outcome }: ShadowPlacementRow) =>
  provider !== "none" && outcome !== "unavailable";

export const isEscalated = ({ chosen, outcome, provisional }: ShadowPlacementRow) =>
  provisional || (chosen === null && outcome !== "applied");

const isNewLabel = (label: string) => label.includes(NEW_LABEL_MARK);

export const rawLabel = ({
  outcome,
  chosen,
  requestKey,
}: ShadowPlacementRow): Option.Option<string> => {
  if (Array.contains(UNLABELLED_OUTCOMES, outcome)) return Option.none();
  if (chosen === null) return Option.liftPredicate(SMALLTALK, () => outcome === "applied");
  if (chosen === SMALLTALK) return Option.some(SMALLTALK);

  return Option.some(
    Option.isSome(newConversationKey(chosen)) ? `${requestKey}/${chosen}` : chosen,
  );
};

const choseNew = (row: ShadowPlacementRow) =>
  row.chosenNew ||
  Option.isSome(Option.flatMap(Option.fromNullable(row.chosen), newConversationKey));

const otherRole = (role: PlacementLogRole) => (role === "primary" ? "shadow" : "primary");

const rowKey = (requestKey: string, messageId: string, role: PlacementLogRole) =>
  `${requestKey}\u0000${messageId}\u0000${role}`;

const BY_BATCH_POSITION = Order.combine(
  Order.mapInput(
    Order.number,
    ({ row }: { readonly row: ShadowPlacementRow }) => row.batchPosition ?? Number.MAX_SAFE_INTEGER,
  ),
  Order.mapInput(Order.string, ({ row }: { readonly row: ShadowPlacementRow }) => row.messageId),
);

export const newLabelAliases = (rows: ReadonlyArray<ShadowPlacementRow>) => {
  const byKey = new Map(
    Array.map(rows, (row) => [rowKey(row.requestKey, row.messageId, row.role), row] as const),
  );
  const anchors = pipe(
    rows,
    Array.filterMap((row) =>
      Option.map(Option.filter(rawLabel(row), isNewLabel), (label) => ({ label, row })),
    ),
    Array.sort(BY_BATCH_POSITION),
    Array.dedupeWith((left, right) => left.label === right.label),
  );

  return new Map(
    Array.filterMap(anchors, ({ label, row }) =>
      pipe(
        Option.fromNullable(byKey.get(rowKey(row.requestKey, row.messageId, otherRole(row.role)))),
        Option.filter(choseNew),
        Option.flatMap(rawLabel),
        Option.filter((resolved) => !isNewLabel(resolved) && resolved !== SMALLTALK),
        Option.map((resolved) => [label, resolved] as const),
      ),
    ),
  );
};

export const labelWith =
  (aliases: ReadonlyMap<string, string>) =>
  (row: ShadowPlacementRow): Option.Option<string> =>
    Option.map(rawLabel(row), (label) => aliases.get(label) ?? label);

export const sameCategory = (left: string, right: string) =>
  left === right || (isNewLabel(left) && isNewLabel(right));

const BY_TIME = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: ShadowPlacementRow) => atMs),
  Order.mapInput(Order.string, ({ id }: ShadowPlacementRow) => id),
);

export const latestRow = (rows: ReadonlyArray<ShadowPlacementRow>) =>
  Array.last(Array.sort(rows, BY_TIME));

export const earliestRow = (rows: ReadonlyArray<ShadowPlacementRow>) =>
  Array.head(Array.sort(rows, BY_TIME));

export const percentile = (values: ReadonlyArray<number>, fraction: number) => {
  const sorted = Array.sort(values, Order.number);

  return Array.get(sorted, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
};

export const latencySummary = (values: ReadonlyArray<number>) => ({
  count: values.length,
  p50Ms: Option.getOrNull(percentile(values, 0.5)),
  p95Ms: Option.getOrNull(percentile(values, 0.95)),
});
