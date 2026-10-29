import type { StoryTaskLogRow } from "#stories/task/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { recordStoryTaskCall, STORY_TASK_WITHHELD_PROBLEM } from "#stories/task/log";
import { makeStoryTaskLogMemory } from "#stories/task/testFixtures";

const ROW: StoryTaskLogRow = {
  organizationId: "org-1",
  storyId: "story-launch",
  task: "brief",
  model: "openai/gpt-6.1-sol",
  promptVersion: "2026-10-24.1",
  input: Option.some({ instructions: "Write the brief.", messages: [] }),
  output: Option.some({ sentences: [{ text: "Dana leaves in March." }] }),
  outcome: "problems",
  problems: ["uncoveredCite: 2", "Sentence 1 quotes “Dana leaves in March”, which is too long."],
  costUsd: 0.01,
  latencyMs: 5,
};

const recorded = (privacy: boolean) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;

    yield* recordStoryTaskCall({ row: ROW, privacy }).pipe(Effect.provide(log.layer));

    return yield* log.rows;
  });

describe("recordStoryTaskCall", () => {
  it.effect("keeps a private row's problem codes and only counts the problems with text", () =>
    Effect.gen(function* () {
      expect(yield* recorded(true)).toStrictEqual([
        {
          ...ROW,
          input: Option.none(),
          output: Option.none(),
          problems: ["uncoveredCite: 2", `${STORY_TASK_WITHHELD_PROBLEM}: 1`],
        },
      ]);
    }),
  );

  it.effect("logs an open row as given", () =>
    Effect.gen(function* () {
      expect(yield* recorded(false)).toStrictEqual([ROW]);
    }),
  );
});
