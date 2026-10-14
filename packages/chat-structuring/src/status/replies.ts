import type { ActedMessage } from "./types.ts";
import { Array, HashSet, Option } from "effect";
import { AFFIRMATIVE, AGREEMENT, normalizedText, wordsOf } from "#acts/index";
import { modelText } from "#contract/index";
import { ASK_ACTS, hasAnyAct } from "./acted.ts";

export const AFFIRMATIVE_MAX_WORDS = 3;

export const agreedWithIndex = (acted: ReadonlyArray<ActedMessage>, index: number) =>
  Option.flatMap(Array.get(acted, index), ({ message }) => {
    const earlier = Array.take(acted, index);

    return Option.orElse(
      Array.findLastIndex(earlier, (entry) => entry.message.id === message.replyToId),
      () => Array.findLastIndex(earlier, (entry) => entry.message.authorId !== message.authorId),
    );
  });

export const isShortAffirmative = (entry: ActedMessage) => {
  const text = modelText(entry.message);

  return AFFIRMATIVE.test(normalizedText(text)) && wordsOf(text).length <= AFFIRMATIVE_MAX_WORDS;
};

const isBareAssent = (entry: ActedMessage) =>
  isShortAffirmative(entry) &&
  !AGREEMENT.test(normalizedText(modelText(entry.message)).replace(AFFIRMATIVE, "").trim());

export const answersAskTo = (entry: ActedMessage, target: ActedMessage) =>
  hasAnyAct(target, ASK_ACTS) &&
  Array.contains(target.addressedTo, entry.message.authorId) &&
  isBareAssent(entry);

export const askAnswerIds = (acted: ReadonlyArray<ActedMessage>) =>
  HashSet.fromIterable(
    Array.filterMap(acted, (entry, index) =>
      Option.as(
        Option.filter(
          Option.flatMap(agreedWithIndex(acted, index), (target) => Array.get(acted, target)),
          (target) => answersAskTo(entry, target),
        ),
        entry.message.id,
      ),
    ),
  );
