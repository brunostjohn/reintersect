import type {
  PromiseChangeKind,
  PromiseClosureRoute,
  PromiseExample,
  PromiseKind,
  PromiseOutcome,
  PromiseStored,
} from "#evals/structuring/promise/types";
import { Array, Option } from "effect";

export type PromiseChangeResult =
  | "right"
  | "missed"
  | "wrong"
  | "falseChange"
  | "falseClosure"
  | "quiet";

export interface PromiseChange {
  readonly path: PromiseKind;
  readonly expected: PromiseChangeKind | "stands";
  readonly route: PromiseClosureRoute | null;
  readonly result: PromiseChangeResult;
  readonly closedBy: PromiseClosureRoute | null;
  readonly where: string;
}

const LABELLED_CHANGES: ReadonlyArray<PromiseChange["expected"]> = [
  "redate",
  "reword",
  "close",
  "done",
];

const ENDING_CHANGES: ReadonlyArray<PromiseChangeKind> = ["close", "done"];

const FALSE_CHANGES: ReadonlyArray<PromiseChangeResult> = ["falseChange", "falseClosure"];

const unlabelledResult = (closed: boolean, revised: boolean): PromiseChangeResult => {
  if (closed) return "falseClosure";

  return revised ? "falseChange" : "quiet";
};

const closureResult = (closed: boolean, revised: boolean): PromiseChangeResult => {
  if (closed) return "right";

  return revised ? "wrong" : "missed";
};

const storedChange = (stored: PromiseStored, outcome: PromiseOutcome): PromiseChange => {
  const { expected } = stored;
  const closure = Array.findLast(outcome.closures, ({ alias }) => alias === stored.alias);
  const revision = Array.findLast(outcome.revisions, ({ alias }) => alias === stored.alias);
  const closed = Option.isSome(closure);
  const revised = Option.isSome(revision);
  const change = (result: PromiseChangeResult): PromiseChange => ({
    path: "stored",
    expected: expected === null ? "stands" : expected.kind,
    route: expected === null ? null : expected.route,
    result,
    closedBy:
      result === "falseClosure"
        ? Option.getOrNull(Option.map(closure, ({ route }) => route))
        : null,
    where: stored.alias,
  });

  if (expected === null) return change(unlabelledResult(closed, revised));
  if (Array.contains(ENDING_CHANGES, expected.kind)) {
    return change(closureResult(closed, revised));
  }
  if (closed) return change("falseClosure");

  return change(
    Option.match(revision, {
      onNone: (): PromiseChangeResult => "missed",
      onSome: ({ dueDate }) => (dueDate === expected.dueDate ? "right" : "wrong"),
    }),
  );
};

export const storedChanges = (example: PromiseExample, outcome: PromiseOutcome) =>
  Array.map(example.stored, (stored) => storedChange(stored, outcome));

export const closedChanges = (example: PromiseExample, outcome: PromiseOutcome) =>
  Array.map(example.closed, ({ messageId, ownerId, route }): PromiseChange => {
    const stillStands = Array.some(
      outcome.candidates,
      (row) => row.messageId === messageId && row.ownerId === ownerId,
    );

    return {
      path: "window",
      expected: "close",
      route,
      result: stillStands ? "missed" : "right",
      closedBy: null,
      where: messageId,
    };
  });

type ChangeFilter = (change: PromiseChange) => boolean;

const tally = (changes: ReadonlyArray<PromiseChange>, keep: ChangeFilter) => {
  const expected = Array.filter(changes, keep);

  return {
    expected: expected.length,
    right: Array.filter(expected, ({ result }) => result === "right").length,
  };
};

const labelled: ChangeFilter = ({ expected }) => Array.contains(LABELLED_CHANGES, expected);

const closing =
  (route: PromiseClosureRoute): ChangeFilter =>
  (change) =>
    change.expected === "close" && change.route === route;

const countWhere = (changes: ReadonlyArray<PromiseChange>, keep: ChangeFilter) =>
  Array.filter(changes, keep).length;

export const changeSummaryOf = (changes: ReadonlyArray<PromiseChange>) => ({
  all: tally(changes, labelled),
  redates: tally(changes, ({ expected }) => expected === "redate"),
  rewords: tally(changes, ({ expected }) => expected === "reword"),
  closures: tally(changes, ({ expected }) => expected === "close"),
  dones: tally(changes, ({ expected }) => expected === "done"),
  closuresByOwner: tally(changes, closing("owner")),
  closuresByRelease: tally(changes, closing("release")),
  stored: tally(changes, (change) => change.path === "stored" && labelled(change)),
  window: tally(changes, (change) => change.path === "window" && labelled(change)),
  missed: countWhere(changes, ({ result }) => result === "missed"),
  wrong: countWhere(changes, ({ result }) => result === "wrong"),
  falseChanges: countWhere(
    changes,
    ({ expected, result }) => expected === "stands" && Array.contains(FALSE_CHANGES, result),
  ),
  falseClosures: countWhere(changes, ({ result }) => result === "falseClosure"),
  falseClosuresByOwner: countWhere(
    changes,
    ({ result, closedBy }) => result === "falseClosure" && closedBy === "owner",
  ),
  falseClosuresByRelease: countWhere(
    changes,
    ({ result, closedBy }) => result === "falseClosure" && closedBy === "release",
  ),
});

export type PromiseChangeSummary = ReturnType<typeof changeSummaryOf>;
