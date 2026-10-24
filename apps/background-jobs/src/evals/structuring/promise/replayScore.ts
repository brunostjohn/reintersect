import type { PromiseSettled } from "#evals/structuring/promise/artifact";
import type {
  LoggedPromiseRow,
  PromiseLabelVerdict,
  PromiseVerdictLabel,
  StoredPromiseRow,
} from "#evals/structuring/promise/replaySchema";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { PROMISE_LABEL_VERDICTS } from "#evals/structuring/promise/replaySchema";

export interface LabelledPromise {
  readonly promise: StoredPromiseRow;
  readonly label: PromiseVerdictLabel;
  readonly line: string;
  readonly earlierLines: ReadonlyArray<string>;
  readonly readable: boolean;
}

export interface RowSettlement {
  readonly row: LoggedPromiseRow;
  readonly settled: PromiseSettled;
}

export const PROMISE_REPLAY_FATES = ["kept", "rewritten", "earlierLine", "dropped"] as const;

type PromiseReplayFate = (typeof PROMISE_REPLAY_FATES)[number];

export interface LabelledFate {
  readonly fate: PromiseReplayFate;
  readonly text: string | null;
  readonly closedLater: boolean;
}

interface Standing {
  readonly messageId: string;
  readonly ownerId: string;
  readonly text: string;
  readonly confidence: number;
}

const lineOf = ({ source, sourceKey }: StoredPromiseRow) =>
  sourceKey.slice(source.length + 1, sourceKey.lastIndexOf(":"));

const spokenKey = (authorId: string, at: string) => `${authorId}@${Date.parse(at)}`;

const messagesOf = (row: LoggedPromiseRow) =>
  Array.flatMap(row.input.targets, ({ message, context }) => [message, ...context]);

const earlierLinesOf = (rows: ReadonlyArray<LoggedPromiseRow>) => {
  const spoken = HashMap.fromIterable(
    Array.map(Array.flatMap(rows, messagesOf), ({ id, authorId, createdAt }) => [
      spokenKey(authorId, createdAt),
      id,
    ]),
  );
  const offered = Array.flatMap(rows, ({ aliases, input }) =>
    Array.filterMap(input.openPromises, ({ alias, ownerId, saidAt }) =>
      Option.all({
        promiseId: Record.get(aliases, alias),
        line: HashMap.get(spoken, spokenKey(ownerId, saidAt)),
      }),
    ),
  );

  return (promiseId: string) =>
    Array.dedupe(
      Array.filterMap(offered, ({ promiseId: offeredId, line }) =>
        Option.liftPredicate(line, () => offeredId === promiseId),
      ),
    );
};

export interface LabelledPromisesOptions {
  readonly pairs: ReadonlyArray<{
    readonly row: StoredPromiseRow;
    readonly label: PromiseVerdictLabel;
  }>;
  readonly rows: ReadonlyArray<LoggedPromiseRow>;
}

export const labelledPromisesOf = ({ pairs, rows }: LabelledPromisesOptions) => {
  const earlier = earlierLinesOf(rows);
  const targets = HashSet.fromIterable(
    Array.flatMap(rows, ({ input }) => Array.map(input.targets, ({ message }) => message.id)),
  );

  return Array.map(pairs, ({ row: promise, label }): LabelledPromise => {
    const line = lineOf(promise);

    return {
      promise,
      label,
      line,
      earlierLines: Array.filter(earlier(promise.id), (id) => id !== line),
      readable: HashSet.has(targets, line),
    };
  });
};

const standingOf = ({ settled }: RowSettlement): ReadonlyArray<Standing> => [
  ...settled.promises,
  ...Array.map(settled.revisions, ({ messageId, authorId, text, confidence }) => ({
    messageId,
    ownerId: authorId,
    text,
    confidence,
  })),
];

const byConfidence = Order.reverse(
  Order.mapInput(Order.number, ({ confidence }: Standing) => confidence),
);

const sameText = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

const closesPromise = (settlements: ReadonlyArray<RowSettlement>, promiseId: string) =>
  Array.some(settlements, ({ row, settled }) =>
    Array.some([...settled.withdrawals, ...settled.releases], ({ alias }) =>
      Option.contains(Record.get(row.aliases, alias), promiseId),
    ),
  );

export const fateOf = (settlements: ReadonlyArray<RowSettlement>) => {
  const standing = Array.flatMap(settlements, standingOf);

  return ({ promise, line, earlierLines }: LabelledPromise): LabelledFate => {
    const owned = (lines: ReadonlyArray<string>) =>
      Array.filter(
        standing,
        ({ messageId, ownerId }) =>
          ownerId === promise.ownerMemberId && Array.contains(lines, messageId),
      );
    const onLine = Array.head(Array.sort(owned([line]), byConfidence));
    const closedLater = closesPromise(settlements, promise.id);

    return Option.match(onLine, {
      onSome: ({ text }) => ({
        fate: sameText(text, promise.text) ? "kept" : "rewritten",
        text,
        closedLater,
      }),
      onNone: () => ({
        fate: Array.isNonEmptyReadonlyArray(owned(earlierLines)) ? "earlierLine" : "dropped",
        text: null,
        closedLater,
      }),
    });
  };
};

export const unlabelledOf = (
  labelled: ReadonlyArray<LabelledPromise>,
  settlements: ReadonlyArray<RowSettlement>,
) => {
  const covered = HashSet.fromIterable(
    Array.flatMap(labelled, ({ line, earlierLines }) => [line, ...earlierLines]),
  );

  return Array.flatMap(settlements, ({ row, settled }) =>
    Array.filterMap(settled.promises, ({ messageId, text, confidence }) =>
      Option.liftPredicate(
        { rowId: row.id, source: row.source, messageId, text, confidence },
        () => !HashSet.has(covered, messageId),
      ),
    ),
  );
};

const fateCounts = (fates: ReadonlyArray<LabelledFate>) => {
  const count = (fate: PromiseReplayFate) =>
    Array.filter(fates, (judged) => judged.fate === fate).length;

  return {
    labelled: fates.length,
    kept: count("kept"),
    rewritten: count("rewritten"),
    earlierLine: count("earlierLine"),
    dropped: count("dropped"),
    closedLater: Array.filter(fates, ({ closedLater }) => closedLater).length,
  };
};

export type PromiseFateCounts = ReturnType<typeof fateCounts>;

export interface JudgedPromise {
  readonly labelled: LabelledPromise;
  readonly fate: LabelledFate;
}

export const fateTable = (judged: ReadonlyArray<JudgedPromise>) => {
  const readable = Array.filter(judged, ({ labelled }) => labelled.readable);
  const counts = (keep: (verdict: PromiseLabelVerdict, label: PromiseVerdictLabel) => boolean) =>
    fateCounts(
      Array.filterMap(readable, ({ labelled, fate }) =>
        Option.liftPredicate(fate, () => keep(labelled.label.verdict, labelled.label)),
      ),
    );

  return {
    byVerdict: Record.fromEntries(
      Array.map(
        PROMISE_LABEL_VERDICTS,
        (verdict) => [verdict, counts((labelledVerdict) => labelledVerdict === verdict)] as const,
      ),
    ),
    byClass: pipe(
      Array.dedupe(
        Array.filterMap(readable, ({ labelled: { label } }) =>
          Option.liftPredicate(`${label.verdict}/${label.class}`, () => label.verdict !== "keep"),
        ),
      ),
      Array.sort(Order.string),
      Array.map(
        (key) => [key, counts((verdict, label) => `${verdict}/${label.class}` === key)] as const,
      ),
      Record.fromEntries,
    ),
    unreadable: Array.map(
      Array.filter(judged, ({ labelled }) => !labelled.readable),
      ({ labelled }) => labelled.promise.id,
    ),
  };
};

export type PromiseFateTable = ReturnType<typeof fateTable>;
