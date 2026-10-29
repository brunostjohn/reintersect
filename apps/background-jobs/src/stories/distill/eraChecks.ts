import type { StorySentence } from "#stories/write/contract";
import type { StoryHistoryEras } from "./schema.ts";
import type { HistoryEra } from "./types.ts";
import { Array, HashMap, Number, Option } from "effect";
import { STORY_HISTORY_ENTRY_MAX_SENTENCES } from "#stories/write/contract";
import { storyWordCount } from "#stories/write/simulate";
import { STORY_HISTORY_ENTRY_MAX_WORDS } from "#stories/write/validate/budgets";
import { quoted } from "#stories/write/validate/problem";
import { holdsSeveralSentences } from "#stories/write/validate/shape";
import { STORY_ERA_MAX_CITES } from "./contract.ts";
import { voiceProblems } from "./voice.ts";

type WrittenEra = StoryHistoryEras["eras"][number];

const sentenceProblems = (era: HistoryEra, { text, cite }: StorySentence) => [
  ...Option.toArray(
    Option.liftPredicate(
      `${quoted(text)} in ${era.key} cites nothing. Cite at least one key from its list.`,
      () => Array.isEmptyReadonlyArray(cite),
    ),
  ),
  ...Option.toArray(
    Option.liftPredicate(
      `${quoted(text)} in ${era.key} holds more than one sentence. Give each sentence its own entry in sentences.`,
      () => holdsSeveralSentences(text),
    ),
  ),
  ...Array.filterMap(Array.dedupe(cite), (key) =>
    Option.liftPredicate(
      `${key} isn't in ${era.key}'s cite list. Cite only ${Array.join(era.cites, ", ")}.`,
      () => !Array.contains(era.cites, key),
    ),
  ),
  ...voiceProblems(text),
];

const writtenProblems = (era: HistoryEra, { sentences }: WrittenEra) => {
  const words = Number.sumAll(Array.map(sentences, ({ text }) => storyWordCount(text)));
  const cites = Array.dedupe(Array.flatMap(sentences, ({ cite }) => cite));

  return [
    ...Array.getSomes([
      Option.liftPredicate(
        `${era.key} needs 1 to ${STORY_HISTORY_ENTRY_MAX_SENTENCES} sentences.`,
        () =>
          Array.isEmptyReadonlyArray(sentences) ||
          sentences.length > STORY_HISTORY_ENTRY_MAX_SENTENCES,
      ),
      Option.liftPredicate(
        `${era.key} has ${words} words; keep it to ${STORY_HISTORY_ENTRY_MAX_WORDS}.`,
        () => words > STORY_HISTORY_ENTRY_MAX_WORDS,
      ),
      Option.liftPredicate(
        `${era.key} cites ${cites.length} keys; cite at most ${STORY_ERA_MAX_CITES}.`,
        () => cites.length > STORY_ERA_MAX_CITES,
      ),
    ]),
    ...Array.flatMap(sentences, (sentence) => sentenceProblems(era, sentence)),
  ];
};

export const eraProblems =
  (eras: ReadonlyArray<HistoryEra>) =>
  ({ eras: written }: StoryHistoryEras) => {
    const listed = HashMap.fromIterable(Array.map(eras, (era) => [era.key, era] as const));
    const keys = Array.map(written, ({ era }) => era);

    return [
      ...Array.filterMap(eras, ({ key }) =>
        Option.liftPredicate(`Write one entry for ${key}.`, () => !Array.contains(keys, key)),
      ),
      ...Array.filterMap(Array.dedupe(keys), (key) =>
        Option.liftPredicate(
          `${key} has more than one entry; write one.`,
          () => Array.filter(keys, (each) => each === key).length > 1,
        ),
      ),
      ...Array.flatMap(written, (entry) =>
        Option.match(HashMap.get(listed, entry.era), {
          onNone: () => [`${entry.era} isn't in <eras>.`],
          onSome: (era) => writtenProblems(era, entry),
        }),
      ),
    ];
  };
