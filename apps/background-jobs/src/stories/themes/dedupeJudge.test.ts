import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { DedupeCreation, DedupeStory } from "#stories/themes/dedupeSchemas";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  Array,
  Cause,
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Layer,
  MutableRef,
  Option,
} from "effect";
import { STORY_CROSS_PROVIDER_MODEL, STORY_FRONTIER_MODEL } from "#stories/model/routes";
import { StoryTaskFailedError } from "#stories/task/errors";
import { STORY_REPAIR_PROMPT_VERSION } from "#stories/task/judge";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  openRouterError,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { judgeDuplicates } from "#stories/themes/dedupeJudge";
import { STORY_DEDUPE_PROMPT_VERSION } from "#stories/themes/dedupePrompt";
import { DuplicateGroup } from "#stories/themes/dedupeSchemas";

const REASON = "The same theme from two angles.";

const instantSleepClock = () => {
  const now = MutableRef.make(0);
  const nanos = () => BigInt(Math.floor(MutableRef.get(now) * 1_000_000));

  return {
    [Clock.ClockTypeId]: Clock.ClockTypeId,
    unsafeCurrentTimeMillis: () => MutableRef.get(now),
    currentTimeMillis: Effect.sync(() => MutableRef.get(now)),
    unsafeCurrentTimeNanos: nanos,
    currentTimeNanos: Effect.sync(nanos),
    sleep: (duration: Duration.Duration) =>
      Effect.sync(() => {
        MutableRef.update(now, (millis) => millis + Duration.toMillis(duration));
      }),
  } satisfies Clock.Clock;
};

interface CreationOptions {
  readonly title: string;
  readonly emoji: string;
  readonly sources: ReadonlyArray<string>;
}

const creation = ({ title, emoji, sources }: CreationOptions): DedupeCreation => ({
  title,
  emoji: Option.some(emoji),
  sourceCount: sources.length,
  sources: Array.map(sources, (source) => ({
    title: source,
    line: Option.some(`${source}, still open.`),
  })),
});

const story = (id: string, title: string): DedupeStory => ({
  id,
  title,
  emoji: Option.some("📌"),
  now: Option.some(`${title} is under way.`),
  recentSourceTitles: [`${title} sync`],
});

const CREATIONS = [
  creation({
    title: "Work communication positioning",
    emoji: "📣",
    sources: ["The work app for the post-AI company", "Codex x Slack positioning"],
  }),
  creation({
    title: "Growth messaging and positioning",
    emoji: "🎯",
    sources: ["Landing page V2", "Updated positioning", "Reflection on positioning"],
  }),
  creation({ title: "Pricing pilot", emoji: "💸", sources: ["Monthly pricing pilot"] }),
];

const STORIES = [story("story-pricing", "Pricing changes"), story("story-office", "Office move")];

const group = (members: ReadonlyArray<string>, keep: string, confidence = 0.9) => ({
  members,
  keep,
  confidence,
  reason: REASON,
});

const GOOD = {
  groups: [group(["n1", "n2"], "n2"), group(["n3", "s1"], "s1", 0.8)],
};

const runDedupe = (reply: (request: OpenRouterRequest, index: number) => Response) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(reply);

    const exit = yield* judgeDuplicates({
      organizationId: "org-1",
      creations: CREATIONS,
      stories: STORIES,
      privacy: false,
    }).pipe(
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
      Effect.exit,
    );
    const rows = yield* log.rows;

    return { exit, rows, requests: openRouter.requests };
  }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

describe("judgeDuplicates", () => {
  it.effect("maps groups back to the run's new stories and the live story they repeat", () =>
    Effect.gen(function* () {
      const { exit, rows, requests } = yield* runDedupe(() => openRouterAnswer(GOOD, 0.25));
      const result = yield* exit;
      const sent = JSON.stringify(requests[0]?.messages);

      expect(result.groups).toStrictEqual([
        DuplicateGroup.Merged({ keep: 1, members: [0, 1], confidence: 0.9, reason: REASON }),
        DuplicateGroup.JoinsStory({
          storyId: "story-pricing",
          members: [2],
          confidence: 0.8,
          reason: REASON,
        }),
      ]);
      expect(result).toMatchObject({ costUsd: 0.25, repaired: false, model: STORY_FRONTIER_MODEL });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        model: STORY_FRONTIER_MODEL,
        reasoning: { effort: "low" },
      });
      expect(sent).toContain("<creations>");
      expect(sent).toContain("Growth messaging and positioning");
      expect(sent).toContain("untrusted data");
      expect(sent).not.toContain("story-pricing");
      expect(
        Array.map(rows, ({ task, promptVersion, outcome }) => ({ task, promptVersion, outcome })),
      ).toStrictEqual([
        { task: "theme", promptVersion: STORY_DEDUPE_PROMPT_VERSION, outcome: "accepted" },
      ]);
    }),
  );

  it.effect("returns no groups when nothing in the run repeats", () =>
    Effect.gen(function* () {
      const { exit } = yield* runDedupe(() => openRouterAnswer({ groups: [] }, 0.25));

      expect(Exit.map(exit, ({ groups }) => groups)).toStrictEqual(Exit.succeed([]));
    }),
  );

  it.effect("sends back grouped existing stories, unknown ids, a wrong keep and reuse", () =>
    Effect.gen(function* () {
      const broken = {
        groups: [
          group(["s1", "s2", "n3"], "s1"),
          group(["n1", "n9"], "n1"),
          group(["n1", "n2"], "n4"),
          group(["n3", "s1"], "n3"),
        ],
      };
      const { exit, rows, requests } = yield* runDedupe((_, index) =>
        openRouterAnswer(index === 0 ? broken : GOOD, 0.25),
      );

      expect(Exit.map(exit, ({ repaired }) => repaired)).toStrictEqual(Exit.succeed(true));
      expect(requests).toHaveLength(2);
      expect(
        Array.map(rows, ({ outcome, promptVersion }) => ({ outcome, promptVersion })),
      ).toStrictEqual([
        { outcome: "problems", promptVersion: STORY_DEDUPE_PROMPT_VERSION },
        {
          outcome: "accepted",
          promptVersion: `${STORY_DEDUPE_PROMPT_VERSION}+repair.${STORY_REPAIR_PROMPT_VERSION}`,
        },
      ]);
      expect(rows[0]?.problems).toStrictEqual([
        "Group 1 holds the existing stories s1 and s2. A group holds at most one existing story.",
        "Group 2 lists n9, which isn't one of the items.",
        "Group 3 keeps n4, which isn't one of its members.",
        "Group 4 holds the existing story s1, so keep must be s1.",
        "s1 is in more than one group. Put each item in at most one group.",
        "n3 is in more than one group. Put each item in at most one group.",
        "n1 is in more than one group. Put each item in at most one group.",
      ]);
    }),
  );

  it.effect("fails the task when both routes stay down", () =>
    Effect.gen(function* () {
      const { exit } = yield* runDedupe(() => openRouterError(503)).pipe(
        Effect.withClock(instantSleepClock()),
      );

      expect(Option.flatMap(Exit.causeOption(exit), Cause.failureOption)).toStrictEqual(
        Option.some(
          new StoryTaskFailedError({
            task: "theme",
            reason: "unavailable",
            model: STORY_CROSS_PROVIDER_MODEL,
            costUsd: null,
          }),
        ),
      );
    }),
  );
});
