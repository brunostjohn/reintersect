import type { PromiseChange, PromiseChangeResult } from "#evals/structuring/promise/changes";
import type {
  PromiseCandidate,
  PromiseClosureRoute,
  PromiseExample,
  PromiseGold,
  PromiseOutcome,
} from "#evals/structuring/promise/types";
import { precisionRecall, ratio } from "@reintersect/chat-structuring/metrics";
import { Array, Duration, Option, Order, Record } from "effect";
import { changeSummaryOf, closedChanges, storedChanges } from "#evals/structuring/promise/changes";

export interface PromiseScoringCase {
  readonly example: PromiseExample;
  readonly shownMessageIds: ReadonlyArray<string>;
  readonly outcome: PromiseOutcome;
}

type DueReading = "exact" | "withinOneDay" | "wrong" | "missed" | "none" | "tolerated" | "invented";

const DAY_MS = Duration.toMillis(Duration.days(1));

const STATED: ReadonlyArray<DueReading> = ["exact", "withinOneDay", "wrong", "missed"];

const UNSTATED: ReadonlyArray<DueReading> = ["none", "tolerated", "invented"];

const WITHIN_ONE_DAY: ReadonlyArray<DueReading> = ["exact", "withinOneDay"];

const DUE_AS_LABELLED: ReadonlyArray<DueReading> = ["exact", "none", "tolerated"];

const QUIET_RESULTS: ReadonlyArray<PromiseChangeResult> = ["right", "quiet"];

const anchorsOf = ({ messageId, alternateMessageIds }: PromiseGold) => [
  messageId,
  ...alternateMessageIds,
];

const preferred = (gold: PromiseGold) =>
  Order.combine(
    Order.mapInput(
      Order.reverse(Order.boolean),
      ({ messageId }: PromiseCandidate) => messageId === gold.messageId,
    ),
    Order.mapInput(Order.reverse(Order.number), ({ confidence }: PromiseCandidate) => confidence),
  );

const daysApart = (left: string, right: string) =>
  Math.abs(Date.parse(`${left}T00:00:00.000Z`) - Date.parse(`${right}T00:00:00.000Z`)) / DAY_MS;

const unstatedReading = (gold: PromiseGold, dueDate: string | null): DueReading => {
  if (dueDate === null) return "none";

  return dueDate === gold.softDueDate ? "tolerated" : "invented";
};

const statedReading = (goldDate: string, dueDate: string | null): DueReading => {
  if (dueDate === null) return "missed";
  if (dueDate === goldDate) return "exact";

  return daysApart(dueDate, goldDate) <= 1 ? "withinOneDay" : "wrong";
};

const dueReading = (gold: PromiseGold, row: PromiseCandidate) =>
  gold.due === null
    ? unstatedReading(gold, row.dueDate)
    : statedReading(gold.due.date, row.dueDate);

const namesEverything = (gold: PromiseGold, row: PromiseCandidate) =>
  Array.every(gold.names, (name) => row.text.toLowerCase().includes(name.toLowerCase()));

const counterpartsMatch = (gold: PromiseGold, row: PromiseCandidate) =>
  Array.every(gold.counterpartIds, (id) => Array.contains(row.counterpartIds, id)) &&
  Array.every(
    row.counterpartIds,
    (id) =>
      Array.contains(gold.counterpartIds, id) || Array.contains(gold.optionalCounterpartIds, id),
  );

const judgeGold =
  ({ shownMessageIds, outcome }: PromiseScoringCase) =>
  (gold: PromiseGold) => {
    const anchors = anchorsOf(gold);
    const ownedOn =
      (lines: ReadonlyArray<string>) =>
      ({ ownerId, messageId }: PromiseCandidate) =>
        ownerId === gold.ownerId && Array.contains(lines, messageId);
    const onAnchors = Array.filter(outcome.candidates, ({ messageId }) =>
      Array.contains(anchors, messageId),
    );
    const matched = Array.head(
      Array.sort(Array.filter(onAnchors, ownedOn(anchors)), preferred(gold)),
    );

    return {
      gold,
      shown: Array.some(anchors, (anchor) => Array.contains(shownMessageIds, anchor)),
      flagged: Array.isNonEmptyReadonlyArray(onAnchors),
      matched,
      due: Option.map(matched, (row) => dueReading(gold, row)),
      counterpartsRight: Option.exists(matched, (row) => counterpartsMatch(gold, row)),
      named: Option.map(
        Option.filter(matched, () => Array.isNonEmptyReadonlyArray(gold.names)),
        (row) => namesEverything(gold, row),
      ),
      staleStands: Array.some(
        outcome.candidates,
        ownedOn(Option.toArray(Option.fromNullable(gold.replacesMessageId))),
      ),
      closedBy: Option.isSome(matched)
        ? Option.none<PromiseClosureRoute>()
        : Option.map(Array.findFirst(outcome.dropped, ownedOn(anchors)), ({ route }) => route),
    };
  };

type JudgedGold = ReturnType<ReturnType<typeof judgeGold>>;

const redateResult = ({ staleStands, due, closedBy }: JudgedGold): PromiseChangeResult => {
  if (staleStands) return "missed";
  if (Option.exists(due, (reading) => Array.contains(DUE_AS_LABELLED, reading))) return "right";

  return Option.isSome(closedBy) ? "falseClosure" : "wrong";
};

const standingResult = ({ closedBy }: JudgedGold): PromiseChangeResult =>
  Option.isSome(closedBy) ? "falseClosure" : "quiet";

const goldChange = (judged: JudgedGold): PromiseChange => {
  const redated = judged.gold.replacesMessageId !== null;
  const result = redated ? redateResult(judged) : standingResult(judged);

  return {
    path: "window",
    expected: redated ? "redate" : "stands",
    route: null,
    result,
    closedBy: result === "falseClosure" ? Option.getOrNull(judged.closedBy) : null,
    where: judged.gold.messageId,
  };
};

const judgeCase = (testCase: PromiseScoringCase) => {
  const { example, outcome } = testCase;
  const golds = Array.map(example.gold, judgeGold(testCase));
  const matchedRows = Array.getSomes(Array.map(golds, ({ matched }) => matched));

  return {
    example,
    golds,
    predicted: outcome.candidates,
    falsePositives: Array.filter(
      outcome.candidates,
      (row) => !Array.some(matchedRows, (matched) => matched === row),
    ),
    changes: [
      ...storedChanges(example, outcome),
      ...Array.map(golds, goldChange),
      ...closedChanges(example, outcome),
    ],
  };
};

type JudgedCase = ReturnType<typeof judgeCase>;

const goldsOf = (cases: ReadonlyArray<JudgedCase>) => Array.flatMap(cases, ({ golds }) => golds);

const detectionOf = (cases: ReadonlyArray<JudgedCase>) => {
  const golds = goldsOf(cases);
  const truePositives = Array.filter(golds, ({ matched }) => Option.isSome(matched)).length;
  const predicted = Array.reduce(cases, 0, (sum, { predicted: rows }) => sum + rows.length);
  const shown = Array.filter(golds, ({ shown: wasShown }) => wasShown).length;

  return {
    examples: cases.length,
    gold: golds.length,
    shown,
    predicted,
    truePositives,
    falsePositives: predicted - truePositives,
    falseNegatives: golds.length - truePositives,
    ...precisionRecall({ truePositives, predicted, actual: golds.length }),
    prefilterRecall: ratio(shown, golds.length),
    modelRecall: ratio(truePositives, shown),
  };
};

const countDue = (golds: ReadonlyArray<JudgedGold>, readings: ReadonlyArray<DueReading>) =>
  Array.filter(golds, ({ due }) =>
    Option.exists(due, (reading) => Array.contains(readings, reading)),
  ).length;

const attributesOf = (golds: ReadonlyArray<JudgedGold>) => {
  const truePositives = Array.filter(golds, ({ matched }) => Option.isSome(matched)).length;
  const flagged = Array.filter(golds, ({ flagged: wasFlagged }) => wasFlagged).length;
  const counterpartsRight = Array.filter(golds, ({ counterpartsRight: right }) => right).length;
  const stated = countDue(golds, STATED);
  const unstated = countDue(golds, UNSTATED);
  const exact = countDue(golds, ["exact"]);
  const withinOneDay = countDue(golds, WITHIN_ONE_DAY);
  const invented = countDue(golds, ["invented"]);
  const textJudged = Array.filter(golds, ({ named }) => Option.isSome(named)).length;
  const textNamed = Array.filter(golds, ({ named }) => Option.contains(named, true)).length;

  return {
    owner: { flagged, right: truePositives, accuracy: ratio(truePositives, flagged) },
    counterparts: {
      judged: truePositives,
      right: counterpartsRight,
      accuracy: ratio(counterpartsRight, truePositives),
    },
    due: {
      stated,
      exact,
      withinOneDay,
      missed: countDue(golds, ["missed"]),
      exactRate: ratio(exact, stated),
      withinOneDayRate: ratio(withinOneDay, stated),
    },
    inventedDue: {
      unstated,
      invented,
      tolerated: countDue(golds, ["tolerated"]),
      rate: ratio(invented, unstated),
    },
    text: { judged: textJudged, named: textNamed, rate: ratio(textNamed, textJudged) },
  };
};

const pushOf = (cases: ReadonlyArray<JudgedCase>) => {
  const rows = Array.filter(
    Array.flatMap(cases, ({ predicted }) => predicted),
    ({ dueDate }) => dueDate !== null,
  ).length;
  const right = countDue(goldsOf(cases), WITHIN_ONE_DAY);

  return { rows, right, precision: ratio(right, rows) };
};

const falsePositivesOf = (cases: ReadonlyArray<JudgedCase>) =>
  Array.flatMap(cases, ({ example, falsePositives }) =>
    Array.map(falsePositives, ({ messageId, text, confidence, dueDate }) => ({
      exampleId: example.id,
      category: example.category,
      source: example.source,
      messageId,
      text,
      confidence,
      dueDate,
    })),
  );

const falseNegativesOf = (cases: ReadonlyArray<JudgedCase>) =>
  Array.flatMap(cases, ({ example, golds }) =>
    Array.filterMap(golds, ({ gold, matched, shown }) =>
      Option.liftPredicate(
        {
          exampleId: example.id,
          category: example.category,
          source: example.source,
          messageId: gold.messageId,
          text: gold.text,
          shown,
        },
        () => Option.isNone(matched),
      ),
    ),
  );

const changeErrorsOf = (cases: ReadonlyArray<JudgedCase>) =>
  Array.flatMap(cases, ({ example, changes }) =>
    Array.filterMap(changes, (change) =>
      Option.liftPredicate(
        { exampleId: example.id, category: example.category, source: example.source, ...change },
        () => !Array.contains(QUIET_RESULTS, change.result),
      ),
    ),
  );

export const scorePromises = (cases: ReadonlyArray<PromiseScoringCase>) => {
  const judged = Array.map(cases, judgeCase);
  const detectionBy = (key: (example: PromiseExample) => string) =>
    Record.map(
      Array.groupBy(judged, ({ example }) => key(example)),
      (group) => detectionOf(group),
    );

  return {
    detection: detectionOf(judged),
    ...attributesOf(goldsOf(judged)),
    push: pushOf(judged),
    changes: changeSummaryOf(Array.flatMap(judged, ({ changes }) => changes)),
    byCategory: detectionBy(({ category }) => category),
    bySource: detectionBy(({ source }) => source),
    byKind: detectionBy(({ kind }) => kind),
    falsePositives: falsePositivesOf(judged),
    falseNegatives: falseNegativesOf(judged),
    changeErrors: changeErrorsOf(judged),
  };
};

export type PromiseScore = ReturnType<typeof scorePromises>;

export type PromiseDetection = PromiseScore["detection"];
