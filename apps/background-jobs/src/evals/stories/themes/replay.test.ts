import type { ThemeJudgeStage } from "#evals/stories/themes/types";
import type { JudgeDuplicatesOptions } from "#stories/themes/dedupeJudge";
import { describe, expect, it } from "@effect/vitest";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Effect, Either, Equal, HashMap, Option, Order, Schema } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { ORACLE_THEME_JUDGE_MODEL, oracleThemeJudgeStage } from "#evals/stories/themes/oracle";
import { DISMISSED_THEME_ID, replayRoomOrder, runThemeReplay } from "#evals/stories/themes/replay";
import { scanReplayTitles } from "#evals/stories/themes/report";
import { scoreThemeReplay } from "#evals/stories/themes/score";
import { leidenSweep } from "#evals/stories/themes/sweep";
import { STORY_RESOLUTIONS } from "#stories/themes/communities";
import { DuplicateGroup } from "#stories/themes/dedupeSchemas";
import { STORY_THEME_MAX_CLUSTERS } from "#stories/themes/judgePrompt";
import { roomAudience } from "#stories/themes/room";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

const corpus = generateStoriesCorpus({ seed: 1 });

const units = corpusStoryUnits(corpus);

const replay = runThemeReplay({
  corpus,
  units,
  embeddings: HashMap.empty(),
  stage: oracleThemeJudgeStage(corpus),
});

const reason = "Scripted same-run check.";

const scriptedCheckStage = (
  groupsOf: (request: JudgeDuplicatesOptions) => ReadonlyArray<DuplicateGroup>,
): ThemeJudgeStage<never, never> => ({
  ...oracleThemeJudgeStage(corpus),
  checkSameRun: (request) =>
    Effect.succeed(
      Either.right({
        groups: groupsOf(request),
        costUsd: 0,
        latencyMs: 0,
        repaired: false,
        model: ORACLE_THEME_JUDGE_MODEL,
      }),
    ),
});

const storyKeys = (state: Effect.Effect.Success<typeof replay>) =>
  Array.map(state.stories, ({ storyId, unitKeys }) => `${storyId}:${Array.join(unitKeys, ",")}`);

describe("theme replay with the gold oracle judge", () => {
  it("runs the workspace room first and the private rooms in key order", () => {
    const order = replayRoomOrder(units);
    const privateRooms = Array.drop(order, 1);

    expect(Array.head(order)).toEqual(Option.some(STORY_UNIT_WORKSPACE_ROOM));
    expect(privateRooms).toEqual(Array.sort(privateRooms, Order.string));
  });

  it.effect("judges in batches the judge accepts and gives each story its room's audience", () =>
    Effect.gen(function* () {
      const state = yield* replay;

      expect(state.calls.length).toBeGreaterThan(0);
      expect(
        Array.every(
          state.calls,
          ({ clusters }) => clusters > 0 && clusters <= STORY_THEME_MAX_CLUSTERS,
        ),
      ).toBe(true);
      expect(Array.some(state.stories, ({ standing }) => standing === "live")).toBe(true);
      expect(
        Array.every(state.stories, ({ roomKey, audience }) =>
          Equal.equals(
            audience,
            roomAudience(Schema.decodeUnknownOption(StoryGateSchema)(roomKey)),
          ),
        ),
      ).toBe(true);
    }),
  );

  it.effect("is deterministic, dismisses the designated theme and leaks no title", () =>
    Effect.gen(function* () {
      const first = yield* replay;
      const second = yield* replay;

      expect(storyKeys(second)).toEqual(storyKeys(first));
      expect(Array.some(first.events, ({ kind }) => kind === "dismissed")).toBe(true);
      expect(scanReplayTitles(corpus, first)).toEqual([]);
    }),
  );

  it.effect("checks each room run that proposes stories once, and the oracle groups nothing", () =>
    Effect.gen(function* () {
      const state = yield* replay;

      expect(state.checks.length).toBeGreaterThan(0);
      expect(
        Array.every(
          state.checks,
          ({ failed, model, clusters }) =>
            !failed && model === ORACLE_THEME_JUDGE_MODEL && clusters > 0,
        ),
      ).toBe(true);
      expect(Array.some(state.events, ({ kind }) => kind === "folded")).toBe(false);
    }),
  );

  it.effect("folds the new stories a scripted check groups into one story", () =>
    Effect.gen(function* () {
      const state = yield* runThemeReplay({
        corpus,
        units,
        embeddings: HashMap.empty(),
        stage: scriptedCheckStage((request) =>
          request.creations.length >= 2
            ? [DuplicateGroup.Merged({ keep: 1, members: [0, 1], confidence: 0.9, reason })]
            : [],
        ),
      });
      const oracle = yield* replay;
      const folded = Array.filter(state.events, ({ kind }) => kind === "folded");

      expect(Array.some(oracle.checks, ({ clusters }) => clusters >= 2)).toBe(true);
      expect(folded.length).toBeGreaterThan(0);
      expect(
        Array.every(folded, ({ unitKeys }) =>
          Array.every(unitKeys, (unitKey) =>
            Array.some(state.stories, (story) => Array.contains(story.unitKeys, unitKey)),
          ),
        ),
      ).toBe(true);
    }),
  );

  it.effect("joins a new story to the live story a scripted check names", () =>
    Effect.gen(function* () {
      const state = yield* runThemeReplay({
        corpus,
        units,
        embeddings: HashMap.empty(),
        stage: scriptedCheckStage((request) =>
          Option.match(Array.head(request.stories), {
            onNone: () => [],
            onSome: ({ id }) => [
              DuplicateGroup.JoinsStory({ storyId: id, members: [0], confidence: 0.9, reason }),
            ],
          }),
        ),
      });
      const folded = Array.filter(state.events, ({ kind }) => kind === "folded");
      const joined = Array.filter(state.events, ({ kind }) => kind === "joined");

      expect(folded.length).toBeGreaterThan(0);
      expect(
        Array.every(folded, (fold) =>
          Array.some(
            joined,
            (join) =>
              join.week === fold.week &&
              join.roomKey === fold.roomKey &&
              Array.every(fold.unitKeys, (unitKey) => Array.contains(join.unitKeys, unitKey)),
          ),
        ),
      ).toBe(true);
    }),
  );

  it.effect("scores the replay and sweeps every resolution", () =>
    Effect.gen(function* () {
      const state = yield* replay;
      const metrics = Either.getOrThrow(
        scoreThemeReplay({ corpus, state, dismissedThemeId: DISMISSED_THEME_ID }),
      );
      const sweep = leidenSweep({ corpus, units, embeddings: HashMap.empty() });

      expect(metrics.goldThemes).toBe(corpus.themes.length - 1);
      expect(metrics.storyF1).not.toBeNull();
      expect(metrics.gateExact).toBe(1);
      expect(sweep.byResolution).toHaveLength(STORY_RESOLUTIONS.length);
      expect(
        Array.every(
          sweep.rooms,
          ({ resolutions }) => resolutions.length === STORY_RESOLUTIONS.length,
        ),
      ).toBe(true);
    }),
  );
});
