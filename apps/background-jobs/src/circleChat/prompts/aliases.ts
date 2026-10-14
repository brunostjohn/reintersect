import type { AssignOutput } from "@reintersect/chat-structuring/contract";
import type { AssignAliases, AssignModelOutput } from "./assign.ts";
import {
  newConversationKey,
  newConversationRef,
  SMALLTALK,
} from "@reintersect/chat-structuring/contract";
import { Array, Either, HashSet, Option, pipe } from "effect";

const NEW_ALIAS = /^N\d{1,3}$/;

type ModelAssignment = AssignModelOutput["assignments"][number];

type Assignment = AssignOutput["assignments"][number];

export interface AliasMapping {
  readonly output: AssignOutput;
  readonly errors: ReadonlyArray<string>;
  readonly unplacedIds: ReadonlyArray<string>;
}

interface Accumulated {
  readonly seen: HashSet.HashSet<string>;
  readonly assignments: ReadonlyArray<Assignment>;
  readonly errors: ReadonlyArray<string>;
}

const resolveConversation = (aliases: AssignAliases, raw: string) => {
  const alias = raw.trim();

  if (alias.toLowerCase() === SMALLTALK) return Either.right(SMALLTALK);
  if (NEW_ALIAS.test(alias)) return Either.right(newConversationRef(alias));

  return Either.fromOption(
    Option.fromNullable(aliases.cards.get(alias)),
    () => `${alias} isn't a listed conversation, a new N<n> or smalltalk`,
  );
};

const validConfidence = (confidence: number) =>
  Number.isFinite(confidence) && confidence >= 0 && confidence <= 1;

const accept =
  (aliases: AssignAliases, targets: HashSet.HashSet<string>) =>
  (state: Accumulated, { message, conversation, confidence }: ModelAssignment): Accumulated => {
    const alias = message.trim();
    const fail = (error: string) => ({ ...state, errors: [...state.errors, error] });

    if (!HashSet.has(targets, alias)) return fail(`${alias} isn't in the list to place`);
    if (HashSet.has(state.seen, alias)) return fail(`${alias} is placed more than once`);
    if (!validConfidence(confidence)) return fail(`${alias} needs a confidence from 0 to 1`);

    return Either.match(resolveConversation(aliases, conversation), {
      onLeft: fail,
      onRight: (resolved) => ({
        seen: HashSet.add(state.seen, alias),
        assignments: [
          ...state.assignments,
          { messageId: aliases.messages.get(alias) ?? alias, conversation: resolved, confidence },
        ],
        errors: state.errors,
      }),
    });
  };

const usedNewKeys = (assignments: ReadonlyArray<Assignment>) =>
  Array.dedupe(
    Array.filterMap(assignments, ({ conversation }) => newConversationKey(conversation)),
  );

const NOTHING_ACCEPTED: Accumulated = { seen: HashSet.empty(), assignments: [], errors: [] };

export const fromAssignAliases = (
  output: AssignModelOutput,
  aliases: AssignAliases,
): AliasMapping => {
  const targets = HashSet.fromIterable(aliases.targets);
  const accumulated = Array.reduce(output.assignments, NOTHING_ACCEPTED, accept(aliases, targets));
  const missing = Array.filter(aliases.targets, (alias) => !HashSet.has(accumulated.seen, alias));
  const hints = new Map(
    Array.map(
      Array.reverse(output.newConversations),
      ({ key, titleHint }) => [key.trim(), titleHint.trim()] as const,
    ),
  );
  const newConversations = Array.map(usedNewKeys(accumulated.assignments), (key) => ({
    key,
    titleHint: hints.get(key) ?? "",
  }));
  const hintErrors = pipe(
    newConversations,
    Array.filter(({ titleHint }) => titleHint === ""),
    Array.map(({ key }) => `${key} needs a titleHint in newConversations`),
  );

  return {
    output: { assignments: accumulated.assignments, newConversations },
    errors: [
      ...accumulated.errors,
      ...Array.map(missing, (alias) => `${alias} has no placement`),
      ...hintErrors,
    ],
    unplacedIds: Array.map(missing, (alias) => aliases.messages.get(alias) ?? alias),
  };
};
