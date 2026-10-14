import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { PromiseAnswer, PromisePromptInput, PromiseTarget } from "./prompt.ts";
import {
  PromiseAliasSchema,
  PromiseFoundSchema,
  PromiseWithdrawnSchema,
} from "@reintersect/chat-structuring/contract";
import { Array, HashMap, Option, Record, Schema } from "effect";
import { resolveDue } from "./due.ts";

type PromiseEntry = PromiseAnswer["promises"][number];

type WithdrawalEntry = PromiseAnswer["withdrawals"][number];

export interface PlacedTarget {
  readonly target: PromiseTarget;
  readonly position: number;
}

export const placedTargets = (targets: ReadonlyArray<PromiseTarget>) =>
  HashMap.fromIterable(
    Array.map(targets, (target, position) => [target.message.id, { target, position }] as const),
  );

const isValidEntry = Schema.is(PromiseFoundSchema);

const isValidWithdrawal = Schema.is(PromiseWithdrawnSchema);

export const isPromiseAlias = Schema.is(PromiseAliasSchema);

export interface PromiseParties {
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
}

export const mayChangePromise = (ownerId: string, message: ChatMessage) =>
  ownerId === message.authorId;

export const mayReleasePromise = (
  { ownerId, counterpartIds }: PromiseParties,
  message: ChatMessage,
) => ownerId !== message.authorId && Array.contains(counterpartIds, message.authorId);

export const madeTo = (
  { source, people }: Pick<PromisePromptInput, "source" | "people">,
  { ownerId, counterpartIds }: PromiseParties,
) =>
  Array.filter(
    source === "dm" ? Record.keys(people) : Array.dedupe(counterpartIds),
    (personId) => personId !== ownerId,
  );

interface ReferenceOptions {
  readonly reference: string;
  readonly placed: PlacedTarget;
  readonly earlier: ReadonlyArray<PromiseEntry>;
  readonly targets: HashMap.HashMap<string, PlacedTarget>;
}

const earlierEntry = ({ reference, placed, earlier, targets }: ReferenceOptions) =>
  Array.findFirst(
    earlier,
    (entry) =>
      entry.key === reference &&
      Option.exists(
        HashMap.get(targets, entry.messageId),
        ({ position }) => position < placed.position,
      ),
  );

const isChangeable = (options: ReferenceOptions) =>
  isPromiseAlias(options.reference)
    ? Array.contains(options.placed.target.canChange, options.reference)
    : Option.exists(earlierEntry(options), ({ ownerId }) =>
        mayChangePromise(ownerId, options.placed.target.message),
      );

const isWithdrawable = (input: PromisePromptInput, options: ReferenceOptions) => {
  const { target } = options.placed;

  return isPromiseAlias(options.reference)
    ? Array.contains([...target.canChange, ...target.canRelease], options.reference)
    : Option.exists(
        earlierEntry(options),
        (entry) =>
          mayChangePromise(entry.ownerId, target.message) ||
          mayReleasePromise(
            { ownerId: entry.ownerId, counterpartIds: madeTo(input, entry) },
            target.message,
          ),
      );
};

const entryProblems = (input: PromisePromptInput, answer: PromiseAnswer) => {
  const targets = placedTargets(input.targets);

  return (entry: PromiseEntry, index: number) =>
    Option.match(HashMap.get(targets, entry.messageId), {
      onNone: () => [`messageId ${entry.messageId} isn't one of the target messages`],
      onSome: (placed) =>
        Array.getSomes([
          Option.liftPredicate(
            `ownerId for ${entry.messageId} must be the author of that message`,
            () => entry.ownerId !== placed.target.message.authorId,
          ),
          Option.liftPredicate(
            `counterpartIds for ${entry.messageId} must come from the people list and leave out the owner`,
            () =>
              Array.some(
                entry.counterpartIds,
                (id) => id === entry.ownerId || !Record.has(input.people, id),
              ),
          ),
          Option.liftPredicate(
            `The entry for ${entry.messageId} has an invalid key, text, date, time, replaces or confidence`,
            () => !isValidEntry(entry),
          ),
          Option.liftPredicate(
            `due for ${entry.messageId} must be after the message and within a year`,
            () =>
              entry.due !== null &&
              isValidEntry(entry) &&
              Option.isNone(
                resolveDue({
                  due: entry.due,
                  timeZone: Option.getOrNull(Record.get(input.timeZones, entry.ownerId)),
                  messageAtMs: Date.parse(placed.target.message.createdAt),
                }),
              ),
          ),
          Option.liftPredicate(`key ${entry.key} is used by more than one entry`, () =>
            Array.some(Array.take(answer.promises, index), ({ key }) => key === entry.key),
          ),
          Option.flatMap(Option.fromNullable(entry.replaces), (reference) =>
            Option.liftPredicate(
              `replaces ${reference} for ${entry.messageId} must be a promise that message can change: one listed under its "can change", or the key of an entry for an earlier target message by the same person`,
              () =>
                !isChangeable({
                  reference,
                  placed,
                  earlier: Array.take(answer.promises, index),
                  targets,
                }),
            ),
          ),
        ]),
    });
};

const withdrawalProblems = (input: PromisePromptInput, answer: PromiseAnswer) => {
  const targets = placedTargets(input.targets);

  return (entry: WithdrawalEntry) =>
    Option.match(HashMap.get(targets, entry.messageId), {
      onNone: () => [`The withdrawal on ${entry.messageId} isn't on one of the target messages`],
      onSome: (placed) =>
        Array.getSomes([
          Option.liftPredicate(
            `The withdrawal on ${entry.messageId} has an invalid promise or confidence`,
            () => !isValidWithdrawal(entry),
          ),
          Option.liftPredicate(
            `The withdrawal on ${entry.messageId} must be for a promise that message can take back or release: one listed under its "can change" or "can release", or the key of an entry for an earlier target message that this person made or that was made to this person`,
            () =>
              !isWithdrawable(input, {
                reference: entry.promise,
                placed,
                earlier: answer.promises,
                targets,
              }),
          ),
        ]),
    });
};

export const promiseProblems = (input: PromisePromptInput) => (answer: PromiseAnswer) => [
  ...Array.flatMap(answer.promises, entryProblems(input, answer)),
  ...Array.flatMap(answer.withdrawals, withdrawalProblems(input, answer)),
];
