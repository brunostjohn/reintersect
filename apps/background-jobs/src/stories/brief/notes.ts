import type { StoryBriefModelOutput } from "./prompt.ts";
import type { StoryBriefHandles } from "./types.ts";
import { Array, HashMap, Option, pipe } from "effect";
import { sentenceLabel, storyBriefProblems } from "./sentences.ts";
import { wordingReusedIn } from "./wording.ts";

type ModelSentence = StoryBriefModelOutput["sections"][number]["sentences"][number];

interface SentenceNoteOptions {
  readonly handles: StoryBriefHandles;
  readonly sentence: ModelSentence;
  readonly label: string;
}

const wordingNotes = ({ handles, sentence, label }: SentenceNoteOptions) => {
  const cited = [...sentence.stories, ...sentence.evidence];

  return pipe(
    wordingReusedIn(handles.wording, sentence.text),
    Array.map(({ handle }) => handle),
    Array.filter((handle) => !Array.contains(cited, handle)),
    Array.dedupe,
    Array.map((handle) =>
      HashMap.has(handles.stories, handle)
        ? `${label} uses the words of ${handle} without listing it. Put ${handle} in stories.`
        : `${label} uses the words of ${handle} without citing it. Put ${handle} in evidence and list the story it belongs to.`,
    ),
  );
};

const REGEX_SYNTAX = /[\\^$.*+?()[\]{}|]/g;

export const namesTitle = (text: string, title: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${title.replace(REGEX_SYNTAX, "\\$&")}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(text);

const titleNotes = ({ handles, sentence, label }: SentenceNoteOptions) =>
  Array.filterMap(Array.dedupe(sentence.stories), (handle) =>
    Option.flatMap(HashMap.get(handles.stories, handle), ({ title }) =>
      Option.liftPredicate(
        `${label} lists ${handle} but doesn't name it. Use that story's exact title in the sentence.`,
        () => !namesTitle(sentence.text, title),
      ),
    ),
  );

const labelledSentences = (output: StoryBriefModelOutput) =>
  Array.flatMap(output.sections, (section) =>
    Array.map(section.sentences, (sentence, position) => ({
      sentence,
      label: sentenceLabel(section, position),
    })),
  );

export const storyBriefWordingNotes =
  (handles: StoryBriefHandles) => (output: StoryBriefModelOutput) =>
    Array.flatMap(labelledSentences(output), ({ sentence, label }) =>
      wordingNotes({ handles, sentence, label }),
    );

export const storyBriefTitleNotes =
  (handles: StoryBriefHandles) => (output: StoryBriefModelOutput) =>
    Array.flatMap(labelledSentences(output), ({ sentence, label }) =>
      titleNotes({ handles, sentence, label }),
    );

export const storyBriefNotes = (handles: StoryBriefHandles) => (output: StoryBriefModelOutput) => {
  const wording = storyBriefWordingNotes(handles)(output);
  const repairing =
    Array.isNonEmptyReadonlyArray(wording) ||
    Array.isNonEmptyReadonlyArray(storyBriefProblems(handles)(output));

  return repairing ? [...wording, ...storyBriefTitleNotes(handles)(output)] : wording;
};
