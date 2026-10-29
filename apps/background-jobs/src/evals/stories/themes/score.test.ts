import type { GoldTheme } from "#evals/stories/corpus/types";
import type { ReplayEvent, ReplayState, ReplayStory } from "#evals/stories/themes/types";
import { describe, expect, it } from "@effect/vitest";
import { STORY_UNGATED_KEY, StoryAudience, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Either, HashMap, HashSet, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { DISMISSED_THEME_ID } from "#evals/stories/themes/replay";
import { scoreThemeReplay } from "#evals/stories/themes/score";
import { replaySourceKey } from "#evals/stories/themes/sources";
import { EMPTY_REPLAY_STATE } from "#evals/stories/themes/state";

const corpus = generateStoriesCorpus({ seed: 1 });

const eligible = HashSet.fromIterable(
  Array.filterMap(corpus.units, ({ unitKey, eligible: isEligible }) =>
    Option.liftPredicate(unitKey, () => isEligible),
  ),
);

const roomOf = (unitKey: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey),
      ({ roomKey }) => roomKey,
    ),
    () => "workspace",
  );

interface StoryOfOptions {
  readonly theme: GoldTheme;
  readonly unitKeys: ReadonlyArray<string>;
  readonly suffix?: string;
}

const storyOf = ({ theme, unitKeys, suffix = "" }: StoryOfOptions): ReplayStory => ({
  storyId: `story-${theme.id}${suffix}`,
  roomKey: roomOf(Array.headNonEmpty(theme.unitKeys)),
  audience: theme.audience,
  title: theme.title,
  emoji: theme.emoji,
  standing: "live",
  unitKeys,
  createdWeek: 1,
  createdUnitKeys: unitKeys,
});

const eligibleKeys = (theme: GoldTheme) =>
  Array.filter(theme.unitKeys, (unitKey) => HashSet.has(eligible, unitKey));

const scoredThemes = Array.filter(corpus.themes, ({ id }) => id !== DISMISSED_THEME_ID);

const promotedEvents = (stories: ReadonlyArray<ReplayStory>): ReadonlyArray<ReplayEvent> =>
  Array.map(stories, (story) => ({
    kind: "promoted",
    week: 12,
    roomKey: story.roomKey,
    storyId: `${story.storyId}-private`,
    targetStoryId: story.storyId,
    unitKeys: Array.filter(story.unitKeys, (unitKey) => roomOf(unitKey) !== story.roomKey),
  }));

const metricsOf = (state: ReplayState) =>
  Either.getOrThrow(scoreThemeReplay({ corpus, state, dismissedThemeId: DISMISSED_THEME_ID }));

describe("scoreThemeReplay", () => {
  it("scores one story per gold theme with exactly its units as perfect", () => {
    const stories = Array.map(scoredThemes, (theme) =>
      storyOf({ theme, unitKeys: eligibleKeys(theme) }),
    );
    const metrics = metricsOf({ ...EMPTY_REPLAY_STATE, stories, events: promotedEvents(stories) });

    expect(metrics.storyPrecision).toBe(1);
    expect(metrics.storyRecall).toBe(1);
    expect(metrics.storyF1).toBe(1);
    expect(metrics.assignmentPrecision).toBe(1);
    expect(metrics.assignmentRecall).toBe(1);
    expect(metrics.purity).toBe(1);
    expect(metrics.decoyStoryRate).toBe(0);
    expect(metrics.extraStoriesPerTheme).toBe(0);
    expect(metrics.audienceExact).toBe(1);
    expect(metrics.audienceTooWide).toBe(0);
    expect(metrics.gateExact).toBe(1);
    expect(metrics.dismissedResurrections).toBe(0);
  });

  it("counts a theme split in two as one match plus an extra story", () => {
    const [split, ...rest] = scoredThemes;
    const keys = eligibleKeys(split);
    const half = Math.ceil(keys.length / 2);
    const stories = [
      storyOf({ theme: split, unitKeys: Array.take(keys, half) }),
      storyOf({ theme: split, unitKeys: Array.drop(keys, half), suffix: "-b" }),
      ...Array.map(rest, (theme) => storyOf({ theme, unitKeys: eligibleKeys(theme) })),
    ];
    const metrics = metricsOf({ ...EMPTY_REPLAY_STATE, stories });

    expect(metrics.storyRecall).toBe(1);
    expect(metrics.storyPrecision).toBeLessThan(1);
    expect(metrics.splitThemes).toBe(1);
    expect(metrics.assignmentRecall).toBeLessThan(1);
  });

  it("counts a story created for the dismissed theme after its dismissal", () => {
    const dismissedTheme = Option.getOrThrow(
      Array.findFirst(corpus.themes, ({ id }) => id === DISMISSED_THEME_ID),
    );
    const keys = eligibleKeys(dismissedTheme);
    const events: ReadonlyArray<ReplayEvent> = [
      {
        kind: "dismissed",
        week: 6,
        roomKey: "workspace",
        storyId: "story-old",
        targetStoryId: null,
        unitKeys: [],
      },
      {
        kind: "created",
        week: 9,
        roomKey: "workspace",
        storyId: "story-new",
        targetStoryId: null,
        unitKeys: keys,
      },
    ];
    const metrics = metricsOf({ ...EMPTY_REPLAY_STATE, events });

    expect(metrics.dismissalExercised).toBe(1);
    expect(metrics.dismissedResurrections).toBe(1);
  });

  it("counts a story wider than its theme's audience as too wide, a leak", () => {
    const privateTheme = Option.getOrThrow(
      Array.findFirst(scoredThemes, ({ audience }) => StoryAudience.$is("Gated")(audience)),
    );
    const stories = [
      {
        ...storyOf({ theme: privateTheme, unitKeys: eligibleKeys(privateTheme) }),
        audience: StoryAudience.Workspace(),
      },
    ];
    const metrics = metricsOf({ ...EMPTY_REPLAY_STATE, stories });

    expect(metrics.audienceTooWide).toBe(1);
    expect(metrics.audienceExact).toBe(0);
  });

  it("holds a private unit joined to a workspace story only while it keeps its own gate", () => {
    const workspaceTheme = Option.getOrThrow(
      Array.findFirst(scoredThemes, ({ audience }) => StoryAudience.$is("Workspace")(audience)),
    );
    const privateUnit = Option.getOrThrow(
      Array.findFirst(
        corpus.units,
        ({ eligible: isEligible, gate, roomKey }) =>
          isEligible && Option.isSome(gate) && roomKey !== "workspace",
      ),
    );
    const story: ReplayStory = {
      ...storyOf({
        theme: workspaceTheme,
        unitKeys: [
          ...Array.filter(
            eligibleKeys(workspaceTheme),
            (unitKey) => roomOf(unitKey) === "workspace",
          ),
          privateUnit.unitKey,
        ],
      }),
      roomKey: "workspace",
    };
    const joinedUnder = (gateKey: string) =>
      metricsOf({
        ...EMPTY_REPLAY_STATE,
        stories: [story],
        sourceGates: HashMap.make([replaySourceKey(story.storyId, privateUnit.unitKey), gateKey]),
      });

    expect(joinedUnder(privateUnit.gateKey)).toMatchObject({ gateExact: 1, crossRoomOwnGate: 1 });
    expect(joinedUnder(STORY_UNGATED_KEY).gateExact).toBeLessThan(1);
    expect(joinedUnder(STORY_UNGATED_KEY).crossRoomOwnGate).toBe(0);
  });

  it("never holds a workspace unit placed in a private story", () => {
    const privateTheme = Option.getOrThrow(
      Array.findFirst(scoredThemes, ({ audience }) => StoryAudience.$is("Gated")(audience)),
    );
    const workspaceUnit = Option.getOrThrow(
      Array.findFirst(
        corpus.units,
        ({ eligible: isEligible, gate }) => isEligible && Option.isNone(gate),
      ),
    );
    const story = storyOf({
      theme: privateTheme,
      unitKeys: [...eligibleKeys(privateTheme), workspaceUnit.unitKey],
    });
    const metrics = metricsOf({
      ...EMPTY_REPLAY_STATE,
      stories: [story],
      sourceGates: HashMap.make([
        replaySourceKey(story.storyId, workspaceUnit.unitKey),
        workspaceUnit.gateKey,
      ]),
    });

    expect(metrics.gateExact).toBeLessThan(1);
    expect(metrics.crossRoomOwnGate).toBe(0);
  });

  it("counts a narrower story, a missed promotion, against exactness but not as too wide", () => {
    const promotion = Option.getOrThrow(
      Array.findFirst(scoredThemes, ({ kind }) => kind === "promotion"),
    );
    const privateRoom = Option.getOrThrow(
      Array.findFirst(promotion.roomKeys, (roomKey) => roomKey !== "workspace"),
    );
    const stories = [
      {
        ...storyOf({ theme: promotion, unitKeys: eligibleKeys(promotion) }),
        audience: StoryAudience.Gated({ gate: StoryGateSchema.make(privateRoom) }),
      },
    ];
    const metrics = metricsOf({ ...EMPTY_REPLAY_STATE, stories });

    expect(metrics.audienceTooWide).toBe(0);
    expect(metrics.audienceExact).toBe(0);
  });
});
