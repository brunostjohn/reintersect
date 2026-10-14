import type { ConsolidateOutput } from "@reintersect/chat-structuring/contract";
import type { ConsolidateAnswer } from "./prompt.ts";
import { cardTitleViolations } from "@reintersect/chat-structuring/contract";
import { Array, Either, HashSet, Option } from "effect";

export interface AliasedMessage {
  readonly id: string;
  readonly postId: string;
}

export interface ConsolidationAliases {
  readonly cards: ReadonlyMap<string, string>;
  readonly messages: ReadonlyMap<string, AliasedMessage>;
  readonly firstMessages: HashSet.HashSet<string>;
  readonly personTitled: HashSet.HashSet<string>;
  readonly titles: ReadonlyMap<string, string>;
}

export interface ReviewedConsolidation {
  readonly output: ConsolidateOutput;
  readonly problems: ReadonlyArray<string>;
}

type Merge = ConsolidateAnswer["merges"][number];
type Split = ConsolidateAnswer["splits"][number];
type Rename = ConsolidateAnswer["renames"][number];

const known = <A>(map: ReadonlyMap<string, A>, alias: string) =>
  Either.fromOption(Option.fromNullable(map.get(alias.trim())), () => `names unknown ${alias}`);

const checkMerge = (aliases: ConsolidationAliases, merge: Merge) =>
  Either.gen(function* () {
    const ids = Array.dedupe(
      yield* Either.all(Array.map(merge.conversations, (alias) => known(aliases.cards, alias))),
    );
    const intoId = yield* known(aliases.cards, merge.into);

    if (ids.length < 2) return yield* Either.left("needs at least two conversations");
    if (!Array.contains(ids, intoId))
      return yield* Either.left("keeps a conversation it doesn't merge");

    return { conversationIds: ids, intoId, reason: merge.reason.trim() };
  });

const checkSplit = (aliases: ConsolidationAliases, split: Split) =>
  Either.gen(function* () {
    const conversationId = yield* known(aliases.cards, split.conversation);
    const message = yield* known(aliases.messages, split.fromMessage);
    const titleHint = split.titleHint.trim();

    if (message.postId !== conversationId) {
      return yield* Either.left("starts at a message from another conversation");
    }
    if (HashSet.has(aliases.firstMessages, message.id)) {
      return yield* Either.left("starts at the conversation's first message");
    }
    if (titleHint === "") return yield* Either.left("needs a title hint");

    return { conversationId, fromMessageId: message.id, titleHint, reason: split.reason.trim() };
  });

const checkRename = (aliases: ConsolidationAliases, rename: Rename) =>
  Either.gen(function* () {
    const conversationId = yield* known(aliases.cards, rename.conversation);
    const title = rename.title.trim();
    const current = aliases.titles.get(conversationId) ?? "";
    const violations = cardTitleViolations(title);

    if (HashSet.has(aliases.personTitled, conversationId)) {
      return yield* Either.left("renames a conversation a person titled");
    }
    if (Array.isNonEmptyReadonlyArray(violations)) {
      return yield* Either.left(
        `has a title that breaks the rules: ${Array.join(violations, ", ")}`,
      );
    }
    if (title.toLowerCase() === current.trim().toLowerCase()) {
      return yield* Either.left("keeps the same title");
    }

    return { conversationId, title, reason: rename.reason.trim() };
  });

const labelled =
  (label: string) =>
  <A>(result: Either.Either<A, string>, index: number) =>
    Either.mapLeft(result, (problem) => `${label} ${index + 1} ${problem}`);

export const reviewConsolidation = (
  answer: ConsolidateAnswer,
  aliases: ConsolidationAliases,
): ReviewedConsolidation => {
  const [mergeProblems, merges] = Array.partitionMap(answer.merges, (merge, index) =>
    labelled("Merge")(checkMerge(aliases, merge), index),
  );
  const [splitProblems, splits] = Array.partitionMap(answer.splits, (split, index) =>
    labelled("Split")(checkSplit(aliases, split), index),
  );
  const [renameProblems, renames] = Array.partitionMap(answer.renames, (rename, index) =>
    labelled("Rename")(checkRename(aliases, rename), index),
  );

  return {
    output: { merges, splits, renames },
    problems: [...mergeProblems, ...splitProblems, ...renameProblems],
  };
};
