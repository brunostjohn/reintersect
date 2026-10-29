import type { StoryComposeState } from "@reintersect/effect/schema";
import type { StoryComposeSource } from "./types";
import { m } from "@reintersect/copy/messages";
import { StoryComposeFailureSchema } from "@reintersect/effect/schema";
import {
  STORY_COMPOSE_PROMPT_MAX_LENGTH,
  STORY_COMPOSE_PROMPT_MIN_LENGTH,
} from "@reintersect/zero/mutations";
import { Match, Option, Schema, String } from "effect";

const isStoryThreadLimitRefusal = Schema.is(
  Schema.Struct({
    type: Schema.Literal("app"),
    details: Schema.Struct({
      _tag: Schema.Literal("InvalidArgumentException"),
      argumentName: Schema.Literal("prompt"),
    }),
  }),
);

const failureOf = (composeFailure: string | null) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(StoryComposeFailureSchema)(composeFailure),
    () => "model_failed" as const,
  );

export const storyComposeView = ({
  composeState,
  composePrompt,
  composeFailure,
}: StoryComposeSource) =>
  Option.map(Option.fromNullable(composeState), (state) => ({
    state,
    prompt: String.trim(composePrompt ?? ""),
    failure: failureOf(composeFailure),
  }));

export const storyComposeStalled = (state: StoryComposeState) =>
  state === "empty" || state === "failed";

export const storyComposeLine = (state: StoryComposeState) =>
  Match.value(state).pipe(
    Match.when("finding", () => m.stories_thread_finding()),
    Match.when("writing", () => m.stories_thread_writing()),
    Match.when("empty", () => m.stories_thread_empty()),
    Match.when("failed", () => m.stories_thread_failed()),
    Match.exhaustive,
  );

export const storyThreadPrompt = (text: string) =>
  Option.liftPredicate(
    String.trim(text),
    (prompt) =>
      prompt.length >= STORY_COMPOSE_PROMPT_MIN_LENGTH &&
      prompt.length <= STORY_COMPOSE_PROMPT_MAX_LENGTH,
  );

export const storyThreadRefusal = (error: unknown) =>
  isStoryThreadLimitRefusal(error) ? ("limit" as const) : ("failed" as const);
