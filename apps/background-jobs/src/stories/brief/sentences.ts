import type { StoryBriefSection, StoryBriefSentence } from "@reintersect/effect/schema";
import type { StoryBriefModelOutput } from "./prompt.ts";
import type {
  SentencesVisibleOptions,
  StoryBriefCitable,
  StoryBriefHandles,
  StoryBriefSourceRef,
} from "./types.ts";
import {
  STORY_BRIEF_SECTION_MAX_SENTENCES,
  STORY_BRIEF_SECTIONS,
} from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { STORY_PROSE } from "#stories/config";
import { proseFeedback, proseViolations } from "#voice/check";
import { scrubDashes } from "#voice/scrub";
import {
  STORY_BRIEF_SENTENCE_MAX_SOURCES,
  STORY_BRIEF_SENTENCE_MAX_STORIES,
  STORY_BRIEF_SENTENCE_MAX_WORDS,
} from "./prompt.ts";
import { briefRefKey } from "./viewers.ts";
import { wordingReusedIn } from "./wording.ts";

const STORY_BRIEF_SENTENCE_MAX_CHARS = 400;

type ModelSection = StoryBriefModelOutput["sections"][number];

type ModelSentence = ModelSection["sentences"][number];

const SECTION_ORDER = Order.mapInput(Order.number, ({ kind }: ModelSection) =>
  STORY_BRIEF_SECTIONS.indexOf(kind),
);

const wordCount = (text: string) =>
  Array.filter(text.trim().split(/\s+/), (word) => word !== "").length;

const listedStories = (handles: StoryBriefHandles, sentence: ModelSentence) =>
  pipe(
    sentence.stories,
    Array.filterMap((handle) => HashMap.get(handles.stories, handle)),
    Array.dedupeWith((left, right) => left.id === right.id),
  );

const citableOf = (handles: StoryBriefHandles, handle: string) =>
  Option.orElse(
    Option.map(HashMap.get(handles.evidence, handle), (evidence): StoryBriefCitable => evidence),
    () => HashMap.get(handles.lines, handle),
  );

const backsAny =
  (storyIds: ReadonlyArray<string>) =>
  ({ storyIds: owners }: StoryBriefCitable) =>
    Array.some(storyIds, (storyId) => HashSet.has(owners, storyId));

export const sentenceLabel = (section: ModelSection, position: number) =>
  `Sentence ${position + 1} of the ${section.kind} section`;

interface SentenceCheckOptions {
  readonly handles: StoryBriefHandles;
  readonly sentence: ModelSentence;
  readonly label: string;
}

const evidenceProblems = ({ handles, sentence, label }: SentenceCheckOptions) => {
  const backsListed = backsAny(Array.map(listedStories(handles, sentence), ({ id }) => id));

  return Array.filterMap(sentence.evidence, (handle) =>
    Option.match(citableOf(handles, handle), {
      onNone: () => Option.some(`${label} cites ${handle}, which isn't an evidence id.`),
      onSome: (cited) =>
        Option.liftPredicate(
          `${label} cites ${handle}, which belongs to a story the sentence doesn't list.`,
          () => !backsListed(cited),
        ),
    }),
  );
};

const sentenceProblems = ({ handles, sentence, label }: SentenceCheckOptions) => {
  const words = wordCount(sentence.text);
  const violations = proseViolations(sentence.text, STORY_PROSE);

  return [
    ...(words === 0 ? [`${label} is empty.`] : []),
    ...(words > STORY_BRIEF_SENTENCE_MAX_WORDS ||
    sentence.text.length > STORY_BRIEF_SENTENCE_MAX_CHARS
      ? [`${label} is too long. Keep it to ${STORY_BRIEF_SENTENCE_MAX_WORDS} words or fewer.`]
      : []),
    ...(Array.isEmptyReadonlyArray(sentence.stories)
      ? [`${label} doesn't list a story. Put the id of every story it draws on in stories.`]
      : []),
    ...(sentence.stories.length > STORY_BRIEF_SENTENCE_MAX_STORIES
      ? [`${label} lists more than ${STORY_BRIEF_SENTENCE_MAX_STORIES} stories.`]
      : []),
    ...Array.filterMap(sentence.stories, (handle) =>
      Option.liftPredicate(
        `${label} lists ${handle}, which isn't a story id.`,
        () => !HashMap.has(handles.stories, handle),
      ),
    ),
    ...evidenceProblems({ handles, sentence, label }),
    ...(Array.isNonEmptyReadonlyArray(violations)
      ? [`${label}: ${proseFeedback(violations)}`]
      : []),
  ];
};

interface SectionCheckOptions {
  readonly handles: StoryBriefHandles;
  readonly section: ModelSection;
  readonly earlier: ReadonlyArray<ModelSection>;
}

const sectionProblems = ({ handles, section, earlier }: SectionCheckOptions) => [
  ...(Array.some(earlier, ({ kind }) => kind === section.kind)
    ? [`The ${section.kind} section appears more than once. Use each kind once at most.`]
    : []),
  ...(Array.isEmptyReadonlyArray(section.sentences)
    ? [`The ${section.kind} section has no sentences. Leave it out instead.`]
    : []),
  ...(section.sentences.length > STORY_BRIEF_SECTION_MAX_SENTENCES
    ? [`The ${section.kind} section has more than ${STORY_BRIEF_SECTION_MAX_SENTENCES} sentences.`]
    : []),
  ...Array.flatMap(section.sentences, (sentence, position) =>
    sentenceProblems({ handles, sentence, label: sentenceLabel(section, position) }),
  ),
];

export const storyBriefProblems = (handles: StoryBriefHandles) => (output: StoryBriefModelOutput) =>
  Array.flatMap(output.sections, (section, index) =>
    sectionProblems({ handles, section, earlier: Array.take(output.sections, index) }),
  );

interface SentenceOfOptions {
  readonly handles: StoryBriefHandles;
  readonly section: StoryBriefSection;
  readonly sentence: ModelSentence;
}

const sentenceOf = ({ handles, section, sentence }: SentenceOfOptions) => {
  const listed = listedStories(handles, sentence);
  const storyIds = Array.map(Array.take(listed, STORY_BRIEF_SENTENCE_MAX_STORIES), ({ id }) => id);
  const evidence = pipe(
    sentence.evidence,
    Array.filterMap((handle) => HashMap.get(handles.evidence, handle)),
    Array.filter(backsAny(storyIds)),
  );
  const sources = pipe(
    [
      ...Array.map(storyIds, (id): StoryBriefSourceRef => ({ kind: "story", id })),
      ...Array.map(evidence, ({ ref }) => ref),
    ],
    Array.dedupeWith((left, right) => briefRefKey(left) === briefRefKey(right)),
    Array.take(STORY_BRIEF_SENTENCE_MAX_SOURCES),
  );

  const gates = pipe(
    [
      ...Array.flatMap(listed, ({ gates: audience }) => audience),
      ...pipe(
        sentence.evidence,
        Array.filterMap((handle) => citableOf(handles, handle)),
        Array.flatMap(({ gates: cited }) => cited),
      ),
      ...Array.flatMap(
        wordingReusedIn(handles.wording, sentence.text),
        ({ gates: reused }) => reused,
      ),
    ],
    Array.dedupe,
    Array.sort(Order.string),
  );

  return {
    section,
    text: scrubDashes(sentence.text.trim()),
    storyIds,
    sources,
    gates,
    accessGates: pipe(
      [...Array.flatMap(listed, ({ shownGates }) => shownGates), ...gates],
      Array.dedupe,
      Array.sort(Order.string),
    ),
  } satisfies StoryBriefSentence;
};

export const draftBriefSentences = (handles: StoryBriefHandles, output: StoryBriefModelOutput) =>
  pipe(
    output.sections,
    Array.dedupeWith((left, right) => left.kind === right.kind),
    Array.sort(SECTION_ORDER),
    Array.flatMap(({ kind, sentences }) =>
      Array.map(Array.take(sentences, STORY_BRIEF_SECTION_MAX_SENTENCES), (sentence) =>
        sentenceOf({ handles, section: kind, sentence }),
      ),
    ),
    Array.filter(
      ({ text, storyIds }) =>
        text !== "" &&
        text.length <= STORY_BRIEF_SENTENCE_MAX_CHARS &&
        Array.isNonEmptyReadonlyArray(storyIds),
    ),
  );

export const sentencesReadableBy = <Sentence extends StoryBriefSentence>(
  sentences: ReadonlyArray<Sentence>,
  readable: HashSet.HashSet<string>,
) =>
  Array.filter(
    sentences,
    ({ storyIds, sources }) =>
      Array.isNonEmptyReadonlyArray(storyIds) &&
      Array.every(storyIds, (id) => HashSet.has(readable, briefRefKey({ kind: "story", id }))) &&
      Array.every(sources, (source) => HashSet.has(readable, briefRefKey(source))),
  );

export const sentencesVisibleTo = ({ sentences, readable, passes }: SentencesVisibleOptions) =>
  Array.filter(sentencesReadableBy(sentences, readable), ({ accessGates }) =>
    Array.every(accessGates, passes),
  );
