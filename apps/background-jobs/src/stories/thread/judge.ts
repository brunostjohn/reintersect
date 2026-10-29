import type { StoryThreadPickOutput } from "./prompt.ts";
import type { ThreadJudgeUnit, ThreadTitle } from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { runStoryTask } from "#stories/task/run";
import { isOneEmoji, problemWhen, repeated, titleProblems } from "#stories/themes/judge";
import {
  STORY_THREAD_MIN_UNITS,
  STORY_THREAD_PROMPT_VERSION,
  STORY_THREAD_TITLE_PROMPT_VERSION,
} from "#stories/thread/contract";
import { StoryThreadPickOutputSchema, threadPickPrompt } from "./prompt.ts";
import { StoryThreadTitleOutputSchema, threadTitlePrompt } from "./titlePrompt.ts";
import { ThreadVerdict } from "./types.ts";

const handlesOf = (units: ReadonlyArray<ThreadJudgeUnit>) =>
  HashMap.fromIterable(Array.map(units, (unit) => [unit.handle, unit] as const));

const pickProblems = (output: StoryThreadPickOutput, units: ReadonlyArray<ThreadJudgeUnit>) => {
  if (output.empty) return [];

  const handles = handlesOf(units);
  const picked = Array.dedupe(output.unitIds);
  const known = Array.filter(picked, (id) => HashMap.has(handles, id));

  return [
    ...Array.map(
      Array.filter(picked, (id) => !HashMap.has(handles, id)),
      (id) => `${id} isn't one of the candidates. Pick only listed candidates.`,
    ),
    ...Array.map(repeated(output.unitIds), (id) => `${id} is listed more than once.`),
    ...Option.toArray(
      problemWhen(
        known.length < STORY_THREAD_MIN_UNITS,
        `Pick at least ${STORY_THREAD_MIN_UNITS} candidates, or set empty to true.`,
      ),
    ),
  ];
};

const verdictOf = (output: StoryThreadPickOutput, units: ReadonlyArray<ThreadJudgeUnit>) => {
  const handles = handlesOf(units);
  const picked = Array.filterMap(Array.dedupe(output.unitIds), (id) => HashMap.get(handles, id));

  return !output.empty && picked.length >= STORY_THREAD_MIN_UNITS
    ? ThreadVerdict.Found({ units: picked })
    : ThreadVerdict.Empty();
};

export interface ThreadJudgeOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly request: string;
  readonly units: ReadonlyArray<ThreadJudgeUnit>;
  readonly privacy: boolean;
}

export const pickThread = Effect.fn("stories.thread.pick")(function* ({
  organizationId,
  storyId,
  request,
  units,
  privacy,
}: ThreadJudgeOptions) {
  yield* Effect.annotateCurrentSpan({ "stories.thread.pick_units": units.length });

  const { value, costUsd, model } = yield* runStoryTask({
    task: "theme",
    organizationId,
    storyId,
    schema: StoryThreadPickOutputSchema,
    prompt: threadPickPrompt({ request, units }),
    problems: (output) => pickProblems(output, units),
    promptVersion: STORY_THREAD_PROMPT_VERSION,
    privacy,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.thread.pick_model": model,
    "stories.thread.pick_cost_usd": costUsd ?? 0,
  });

  return verdictOf(value, units);
});

const titleOutputProblems = ({ title, emoji }: ThreadTitle) => [
  ...titleProblems("The title", title),
  ...Option.toArray(problemWhen(!isOneEmoji(emoji), "emoji must be exactly one emoji.")),
];

export const titleThread = Effect.fn("stories.thread.title")(function* ({
  organizationId,
  storyId,
  request,
  units,
  privacy,
}: ThreadJudgeOptions) {
  yield* Effect.annotateCurrentSpan({ "stories.thread.title_units": units.length });

  const { value, costUsd, model } = yield* runStoryTask({
    task: "theme",
    organizationId,
    storyId,
    schema: StoryThreadTitleOutputSchema,
    prompt: threadTitlePrompt({ request, units }),
    problems: titleOutputProblems,
    promptVersion: STORY_THREAD_TITLE_PROMPT_VERSION,
    privacy,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.thread.title_model": model,
    "stories.thread.title_cost_usd": costUsd ?? 0,
  });

  return { title: value.title.trim(), emoji: value.emoji.trim() } satisfies ThreadTitle;
});
