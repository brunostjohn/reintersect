import type { PromiseAnswer, PromisePromptInput } from "./prompt.ts";
import type {
  ExtractedPromise,
  IgnoredPromiseChange,
  PromiseRevision,
  PromiseSettlement,
  PromiseWithdrawal,
} from "./types.ts";
import { Array, HashMap, Option, Order, pipe, Record } from "effect";
import { resolveDue } from "./due.ts";
import {
  isPromiseAlias,
  madeTo,
  mayChangePromise,
  mayReleasePromise,
  type PlacedTarget,
  placedTargets,
} from "./problems.ts";

type PromiseEntry = PromiseAnswer["promises"][number];

type WithdrawalEntry = PromiseAnswer["withdrawals"][number];

interface StandingPromise {
  readonly key: string;
  readonly promise: ExtractedPromise;
}

type OwnerChange =
  | { readonly _tag: "Revision"; readonly revision: PromiseRevision }
  | { readonly _tag: "Withdrawal"; readonly withdrawal: PromiseWithdrawal };

interface Settling {
  readonly standing: ReadonlyArray<StandingPromise>;
  readonly byOwner: HashMap.HashMap<string, OwnerChange>;
  readonly released: ReadonlyArray<PromiseWithdrawal>;
  readonly ignored: ReadonlyArray<IgnoredPromiseChange>;
}

const NOTHING_SETTLED: Settling = {
  standing: [],
  byOwner: HashMap.empty(),
  released: [],
  ignored: [],
};

interface PromiseStep {
  readonly _tag: "Promise";
  readonly entry: PromiseEntry;
  readonly placed: PlacedTarget;
  readonly ordinal: number;
}

interface WithdrawalStep {
  readonly _tag: "Withdrawal";
  readonly entry: WithdrawalEntry;
  readonly placed: PlacedTarget;
}

type Step = PromiseStep | WithdrawalStep;

const inTargetOrder = Order.combine(
  Order.mapInput(Order.number, ({ placed }: Step) => placed.position),
  Order.mapInput(Order.number, ({ _tag }: Step) => (_tag === "Promise" ? 0 : 1)),
);

export interface SettlePromisesOptions {
  readonly input: PromisePromptInput;
  readonly answer: PromiseAnswer;
  readonly minConfidence: number;
}

const stepsOf = ({ input, answer, minConfidence }: SettlePromisesOptions) => {
  const targets = placedTargets(input.targets);
  const ordinalOf = (entry: PromiseEntry, index: number) =>
    Array.filter(
      Array.take(answer.promises, index),
      (earlier) => earlier.messageId === entry.messageId && earlier.confidence >= minConfidence,
    ).length;

  return Array.sort(
    [
      ...Array.filterMap(answer.promises, (entry, index) =>
        Option.map(
          HashMap.get(targets, entry.messageId),
          (placed): Step => ({ _tag: "Promise", entry, placed, ordinal: ordinalOf(entry, index) }),
        ),
      ),
      ...Array.filterMap(answer.withdrawals, (entry) =>
        Option.map(
          HashMap.get(targets, entry.messageId),
          (placed): Step => ({ _tag: "Withdrawal", entry, placed }),
        ),
      ),
    ],
    inTargetOrder,
  );
};

const offeredAlias = (reference: string, aliases: ReadonlyArray<string>) =>
  Option.liftPredicate(
    reference,
    (alias) => isPromiseAlias(alias) && Array.contains(aliases, alias),
  );

const standingFor = (state: Settling, reference: string) =>
  Array.findFirst(state.standing, ({ key }) => key === reference);

const without = (standing: ReadonlyArray<StandingPromise>, key: string) =>
  Array.filter(standing, (entry) => entry.key !== key);

const ignoring = (state: Settling, change: IgnoredPromiseChange): Settling => ({
  ...state,
  ignored: Array.append(state.ignored, change),
});

const closesStanding = (
  input: PromisePromptInput,
  { promise }: StandingPromise,
  { target }: PlacedTarget,
) => {
  const counterpartIds = madeTo(input, promise);

  return (
    mayChangePromise(promise.ownerId, target.message) ||
    (counterpartIds.length === 1 &&
      mayReleasePromise({ ownerId: promise.ownerId, counterpartIds }, target.message))
  );
};

const settleWithdrawal = (
  state: Settling,
  { entry, placed }: WithdrawalStep,
  { input, minConfidence }: SettlePromisesOptions,
): Settling => {
  if (entry.confidence < minConfidence) {
    return ignoring(state, {
      kind: "withdraw",
      messageId: entry.messageId,
      promise: entry.promise,
      confidence: entry.confidence,
    });
  }

  const closure = (alias: string): PromiseWithdrawal => ({
    alias,
    messageId: entry.messageId,
    authorId: placed.target.message.authorId,
    confidence: entry.confidence,
  });
  const takenBack = Option.map(
    offeredAlias(entry.promise, placed.target.canChange),
    (alias): Settling => ({
      ...state,
      byOwner: HashMap.set(state.byOwner, alias, {
        _tag: "Withdrawal",
        withdrawal: closure(alias),
      }),
    }),
  );
  const released = Option.map(
    offeredAlias(entry.promise, placed.target.canRelease),
    (alias): Settling => ({ ...state, released: Array.append(state.released, closure(alias)) }),
  );
  const dropped = Option.map(
    Option.filter(standingFor(state, entry.promise), (standing) =>
      closesStanding(input, standing, placed),
    ),
    ({ key }): Settling => ({ ...state, standing: without(state.standing, key) }),
  );

  return Option.getOrElse(Option.firstSomeOf([takenBack, released, dropped]), () => state);
};

const extractedOf = (
  input: PromisePromptInput,
  { entry, placed, ordinal }: PromiseStep,
): ExtractedPromise => ({
  messageId: entry.messageId,
  ownerId: entry.ownerId,
  counterpartIds: Array.dedupe(entry.counterpartIds),
  text: entry.text.trim(),
  dueAt: Option.flatMap(Option.fromNullable(entry.due), (due) =>
    resolveDue({
      due,
      timeZone: Option.getOrNull(Record.get(input.timeZones, entry.ownerId)),
      messageAtMs: Date.parse(placed.target.message.createdAt),
    }),
  ),
  confidence: entry.confidence,
  ordinal,
});

const settlePromise = (
  state: Settling,
  step: PromiseStep,
  { input, minConfidence }: SettlePromisesOptions,
): Settling => {
  const { entry, placed } = step;
  const replaces = Option.fromNullable(entry.replaces);

  if (entry.confidence < minConfidence) {
    return Option.match(replaces, {
      onNone: () => state,
      onSome: (promise) =>
        ignoring(state, {
          kind: "replace",
          messageId: entry.messageId,
          promise,
          confidence: entry.confidence,
        }),
    });
  }

  const stated = extractedOf(input, step);

  return Option.match(
    Option.flatMap(replaces, (reference) => offeredAlias(reference, placed.target.canChange)),
    {
      onSome: (alias) => ({
        ...state,
        byOwner: HashMap.set(state.byOwner, alias, {
          _tag: "Revision",
          revision: {
            alias,
            messageId: stated.messageId,
            authorId: placed.target.message.authorId,
            text: stated.text,
            dueAt: stated.dueAt,
            confidence: stated.confidence,
            ordinal: stated.ordinal,
          },
        }),
      }),
      onNone: () => {
        const replaced = pipe(
          Option.flatMap(replaces, (reference) => standingFor(state, reference)),
          Option.filter(({ promise }) => mayChangePromise(promise.ownerId, placed.target.message)),
        );
        const counterpartIds = Option.match(replaced, {
          onNone: () => stated.counterpartIds,
          onSome: (earlier) =>
            Array.isNonEmptyReadonlyArray(stated.counterpartIds)
              ? stated.counterpartIds
              : earlier.promise.counterpartIds,
        });

        return {
          ...state,
          standing: Array.append(
            Option.match(replaced, {
              onNone: () => state.standing,
              onSome: ({ key }) => without(state.standing, key),
            }),
            { key: entry.key, promise: { ...stated, counterpartIds } },
          ),
        };
      },
    },
  );
};

export const settlePromises = (options: SettlePromisesOptions): PromiseSettlement => {
  const settled = Array.reduce(stepsOf(options), NOTHING_SETTLED, (state, step) =>
    step._tag === "Promise"
      ? settlePromise(state, step, options)
      : settleWithdrawal(state, step, options),
  );
  const changes = Array.fromIterable(HashMap.values(settled.byOwner));

  return {
    promises: Array.map(settled.standing, ({ promise }) => promise),
    revisions: Array.filterMap(changes, (change) =>
      change._tag === "Revision" ? Option.some(change.revision) : Option.none(),
    ),
    withdrawals: Array.filterMap(changes, (change) =>
      change._tag === "Withdrawal" ? Option.some(change.withdrawal) : Option.none(),
    ),
    releases: pipe(
      settled.released,
      Array.filter(({ alias }) => !HashMap.has(settled.byOwner, alias)),
      Array.dedupeWith(
        (left, right) => left.alias === right.alias && left.authorId === right.authorId,
      ),
    ),
    ignored: settled.ignored,
  };
};

export const EMPTY_PROMISE_SETTLEMENT: PromiseSettlement = {
  promises: [],
  revisions: [],
  withdrawals: [],
  releases: [],
  ignored: [],
};
