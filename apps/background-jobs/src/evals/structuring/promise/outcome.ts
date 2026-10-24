import type { PromiseAnswer, PromisePromptInput } from "#dmExtras/promises/prompt";
import type { ExtractedPromise, PromiseSettlement } from "#dmExtras/promises/types";
import type { PromiseCallRecord, PromiseSettled } from "#evals/structuring/promise/artifact";
import type {
  PromiseCandidate,
  PromiseClosureOutcome,
  PromiseClosureRoute,
  PromiseDroppedOutcome,
  PromiseExample,
  PromiseOutcome,
} from "#evals/structuring/promise/types";
import { Array, HashSet, Option, Order, pipe, Record } from "effect";
import { localStamp } from "#dmExtras/promises/due";
import { promiseProblems } from "#dmExtras/promises/problems";
import { settlePromises } from "#dmExtras/promises/settle";
import { withoutPromises } from "#dmExtras/promises/standalone";
import { counterpartsWithout } from "#dmExtras/promises/write";
import { EMPTY_SETTLED } from "#evals/structuring/promise/artifact";
import { promiseInputOf } from "#evals/structuring/promise/input";

type WithdrawalEntry = PromiseAnswer["withdrawals"][number];

type Closure = PromiseSettlement["withdrawals"][number];

const LOCAL_DATE_START = 4;

const LOCAL_DATE_END = 14;

const EMPTY_OUTCOME: PromiseOutcome = {
  candidates: [],
  dropped: [],
  revisions: [],
  closures: [],
};

export const acceptedAnswer = (
  input: PromisePromptInput,
  answers: ReadonlyArray<PromiseAnswer | null>,
) =>
  pipe(
    Array.last(answers),
    Option.flatMap((answer) => Option.fromNullable(answer)),
    Option.filter((answer) => promiseProblems(input)(answer).length === 0),
  );

export const promiseAnswersOf = (calls: ReadonlyArray<PromiseCallRecord>) => {
  const [standalone, promise] = Array.partition(calls, ({ pass }) => pass === "promise");
  const unclear = Array.flatMap(standalone, ({ unclear: keys }) => keys);

  return Array.map(promise, ({ answer }) =>
    answer === null ? null : withoutPromises(answer, unclear),
  );
};

const isoOf = (dueAt: Option.Option<Date>) =>
  Option.getOrNull(Option.map(dueAt, (due) => due.toISOString()));

const closureRow = ({ alias, messageId, authorId, confidence }: Closure) => ({
  alias,
  messageId,
  authorId,
  confidence,
});

export const settledOf = (settlement: PromiseSettlement): PromiseSettled => ({
  promises: Array.map(settlement.promises, (promise) => ({
    messageId: promise.messageId,
    ownerId: promise.ownerId,
    counterpartIds: promise.counterpartIds,
    text: promise.text,
    dueAt: isoOf(promise.dueAt),
    confidence: promise.confidence,
    ordinal: promise.ordinal,
  })),
  revisions: Array.map(settlement.revisions, (revision) => ({
    alias: revision.alias,
    messageId: revision.messageId,
    authorId: revision.authorId,
    text: revision.text,
    dueAt: isoOf(revision.dueAt),
    confidence: revision.confidence,
    ordinal: revision.ordinal,
  })),
  withdrawals: Array.map(settlement.withdrawals, closureRow),
  releases: Array.map(settlement.releases, closureRow),
  ignored: Array.map(settlement.ignored, ({ kind, messageId, promise, confidence }) => ({
    kind,
    messageId,
    promise,
    confidence,
  })),
});

export interface SettledAtOptions {
  readonly example: PromiseExample;
  readonly answer: Option.Option<PromiseAnswer>;
  readonly minConfidence: number;
}

export const settledAt = ({ example, answer, minConfidence }: SettledAtOptions) =>
  Option.match(Option.all({ input: promiseInputOf(example), accepted: answer }), {
    onNone: () => EMPTY_SETTLED,
    onSome: ({ input, accepted }) =>
      settledOf(settlePromises({ input, answer: accepted, minConfidence })),
  });

const millisOf = (instant: string | null) => (instant === null ? null : Date.parse(instant));

const sorted = (keys: ReadonlyArray<string>) => Array.sort(keys, Order.string);

const closureKeys = (closures: PromiseSettled["withdrawals"]) =>
  sorted(
    Array.map(closures, ({ alias, messageId, authorId, confidence }) =>
      JSON.stringify([alias, messageId, authorId, confidence]),
    ),
  );

const fingerprint = ({ promises, revisions, withdrawals, releases }: PromiseSettled) =>
  JSON.stringify([
    sorted(
      Array.map(promises, ({ messageId, ownerId, counterpartIds, text, dueAt, confidence }) =>
        JSON.stringify([
          messageId,
          ownerId,
          sorted(counterpartIds),
          text,
          millisOf(dueAt),
          confidence,
        ]),
      ),
    ),
    sorted(
      Array.map(revisions, ({ alias, messageId, text, dueAt, confidence }) =>
        JSON.stringify([alias, messageId, text, millisOf(dueAt), confidence]),
      ),
    ),
    closureKeys(withdrawals),
    closureKeys(releases),
  ]);

export const sameSettled = (left: PromiseSettled, right: PromiseSettled) =>
  fingerprint(left) === fingerprint(right);

const rowId = ({ messageId, ordinal }: Pick<ExtractedPromise, "messageId" | "ordinal">) =>
  `${messageId}#${ordinal}`;

const dueDateIn = (example: PromiseExample) => (ownerId: string, dueAt: Option.Option<Date>) =>
  Option.getOrNull(
    Option.map(dueAt, (due) =>
      localStamp(due.getTime(), Option.getOrNull(Record.get(example.timeZones, ownerId))).slice(
        LOCAL_DATE_START,
        LOCAL_DATE_END,
      ),
    ),
  );

const candidateIn =
  (example: PromiseExample) =>
  (promise: ExtractedPromise): PromiseCandidate => ({
    messageId: promise.messageId,
    ownerId: promise.ownerId,
    counterpartIds: counterpartsWithout(
      promise.ownerId,
      example.source === "dm" ? Record.keys(example.people) : promise.counterpartIds,
    ),
    text: promise.text,
    dueDate: dueDateIn(example)(promise.ownerId, promise.dueAt),
    confidence: promise.confidence,
  });

const storedOwner = (example: PromiseExample, alias: string) =>
  Option.map(
    Array.findFirst(example.stored, (stored) => stored.alias === alias),
    ({ ownerId }) => ownerId,
  );

const authorOf = (example: PromiseExample, messageId: string) =>
  Option.map(
    Array.findFirst(example.messages, ({ id }) => id === messageId),
    ({ authorId }) => authorId,
  );

const takesBackOwn =
  (example: PromiseExample, answer: PromiseAnswer) =>
  ({ messageId, promise }: WithdrawalEntry) => {
    const owner = Option.orElse(storedOwner(example, promise), () =>
      Option.map(
        Array.findFirst(answer.promises, ({ key }) => key === promise),
        ({ ownerId }) => ownerId,
      ),
    );

    return Option.exists(
      Option.all([owner, authorOf(example, messageId)]),
      ([ownerId, authorId]) => ownerId === authorId,
    );
  };

const droppedBy =
  (example: PromiseExample, route: PromiseClosureRoute) =>
  (before: PromiseSettlement, after: PromiseSettlement) => {
    const standing = HashSet.fromIterable(Array.map(after.promises, rowId));

    return Array.map(
      Array.filter(before.promises, (promise) => !HashSet.has(standing, rowId(promise))),
      (promise): PromiseDroppedOutcome => ({ ...candidateIn(example)(promise), route }),
    );
  };

const releaseClosures = (example: PromiseExample, releases: PromiseSettlement["releases"]) =>
  Array.filterMap(example.stored, ({ alias, counterpartIds }) => {
    const mine = Array.filter(releases, (release) => release.alias === alias);
    const everyoneReleased =
      Array.isNonEmptyReadonlyArray(counterpartIds) &&
      Array.every(counterpartIds, (personId) =>
        Array.some(mine, ({ authorId }) => authorId === personId),
      );

    return Option.map(
      Option.filter(Array.last(mine), () => everyoneReleased),
      ({ messageId, confidence }): PromiseClosureOutcome => ({
        alias,
        messageId,
        route: "release",
        confidence,
      }),
    );
  });

export const outcomeAt = ({ example, answer, minConfidence }: SettledAtOptions): PromiseOutcome =>
  Option.match(Option.all({ input: promiseInputOf(example), accepted: answer }), {
    onNone: () => EMPTY_OUTCOME,
    onSome: ({ input, accepted }) => {
      const settleWith = (withdrawals: ReadonlyArray<WithdrawalEntry>) =>
        settlePromises({ input, answer: { ...accepted, withdrawals }, minConfidence });
      const settlement = settleWith(accepted.withdrawals);
      const ownerOnly = settleWith(
        Array.filter(accepted.withdrawals, takesBackOwn(example, accepted)),
      );

      return {
        candidates: Array.map(settlement.promises, candidateIn(example)),
        dropped: [
          ...droppedBy(example, "owner")(settleWith([]), ownerOnly),
          ...droppedBy(example, "release")(ownerOnly, settlement),
        ],
        revisions: Array.map(settlement.revisions, ({ alias, messageId, dueAt, confidence }) => ({
          alias,
          messageId,
          dueDate: dueDateIn(example)(
            Option.getOrElse(storedOwner(example, alias), () => ""),
            dueAt,
          ),
          confidence,
        })),
        closures: [
          ...Array.map(
            settlement.withdrawals,
            ({ alias, messageId, confidence }): PromiseClosureOutcome => ({
              alias,
              messageId,
              route: "owner",
              confidence,
            }),
          ),
          ...releaseClosures(example, settlement.releases),
        ],
      };
    },
  });
