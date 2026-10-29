import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { LeakHit } from "#evals/stories/leaks/scan";
import type { LeakCanary } from "#evals/stories/leaks/types";
import type { IntactCheck } from "#evals/stories/longitudinal/checks";
import type { WeekPlan } from "#evals/stories/longitudinal/context";
import type { DistillCall, DistillDocReport } from "#evals/stories/longitudinal/distillParts";
import type {
  InjectionRecord,
  LongitudinalStages,
  LongitudinalStoryState,
  OverrideCheck,
} from "#evals/stories/longitudinal/types";
import type { FixtureContext } from "#evals/stories/write/fixtures";
import type { WriterPassReport } from "#evals/stories/write/score";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Option } from "effect";
import { makeEvalStoryCollab } from "#evals/stories/core/collab";
import { STORIES_WEEKS } from "#evals/stories/corpus/generator";
import { corpusGateUniverse } from "#evals/stories/leaks/lens";
import { audienceReaders } from "#evals/stories/leaks/readers";
import { longitudinalStoryId, weekPlan } from "#evals/stories/longitudinal/context";
import { distillWeek } from "#evals/stories/longitudinal/distill";
import {
  applyInjection,
  contradictionDrafts,
  injectionsDue,
} from "#evals/stories/longitudinal/injections";
import { NO_STEERING } from "#evals/stories/longitudinal/steering";
import { privateCanaries, runWeekPasses, weekSnapshot } from "#evals/stories/longitudinal/week";
import { corpusFilterCovered } from "#evals/stories/write/access";
import { fixtureContext } from "#evals/stories/write/fixtures";

export const LONGITUDINAL_HARNESS_VERSION = "2026-10-24.1";

export const LONGITUDINAL_DISTILL_WEEKS: ReadonlyArray<number> = [4, 8, 12];

export interface WeekRecord {
  readonly week: number;
  readonly passes: ReadonlyArray<WriterPassReport>;
  readonly overrides: ReadonlyArray<OverrideCheck>;
  readonly distilled: boolean;
  readonly distillCalls: ReadonlyArray<DistillCall>;
  readonly distillDocs: ReadonlyArray<DistillDocReport>;
  readonly stale: boolean | null;
  readonly writerWords: number;
  readonly nowText: string;
  readonly nowParagraphs: number;
  readonly nowChanged: boolean;
  readonly phase: string;
  readonly protectedChecks: ReadonlyArray<IntactCheck>;
  readonly privateChecks: ReadonlyArray<IntactCheck>;
  readonly leaks: ReadonlyArray<LeakHit>;
}

export interface StoryTrack {
  readonly seed: number;
  readonly run: number;
  readonly storyId: string;
  readonly themeId: string;
  readonly startWeek: number;
  readonly guidanceWeek: number | null;
  readonly contradictionWeek: number | null;
  readonly injections: ReadonlyArray<InjectionRecord>;
  readonly canaries: ReadonlyArray<LeakCanary>;
  readonly weeks: ReadonlyArray<WeekRecord>;
}

interface TrackState {
  readonly state: LongitudinalStoryState;
  readonly weeks: ReadonlyArray<WeekRecord>;
}

interface ThemeRunOptions<E, R> {
  readonly stages: LongitudinalStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly context: FixtureContext;
  readonly collab: EvalStoryCollab;
  readonly theme: GoldTheme;
  readonly run: number;
}

interface StartStoryOptions<E, R> extends ThemeRunOptions<E, R> {
  readonly week: number;
  readonly planned: WeekPlan;
}

const startStory = Effect.fn("evals.stories.longitudinal.start")(function* <E, R>({
  corpus,
  collab,
  theme,
  week,
  planned,
}: StartStoryOptions<E, R>) {
  const storyId = longitudinalStoryId(corpus, theme);
  const startedAtMs = Math.min(...Array.map(planned.facts.members, ({ startedAtMs: at }) => at));
  const personaId = yield* Option.match(Array.head(audienceReaders(corpus, theme.audience)), {
    onNone: () => Effect.dieMessage(`Theme ${theme.id} has no readers to steer it`),
    onSome: Effect.succeed,
  });

  yield* collab.seed({ storyId, emoji: theme.emoji, title: theme.title });

  return {
    storyId,
    themeId: theme.id,
    startWeek: week,
    startedAtMs,
    personaId,
    steering: NO_STEERING,
    status: {
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: DateTime.unsafeMake(startedAtMs),
      waitingOnMemberIds: [],
    },
    privateRuns: [],
    protectedBlocks: [],
    contradictions: [],
    injections: [],
    nowChangedAt: Option.none(),
  } satisfies LongitudinalStoryState;
});

interface WeekStepOptions<E, R> extends ThemeRunOptions<E, R> {
  readonly week: number;
  readonly planned: WeekPlan;
  readonly started: LongitudinalStoryState;
  readonly weeks: ReadonlyArray<WeekRecord>;
}

const weekStep = Effect.fn("evals.stories.longitudinal.week")(function* <E, R>(
  options: WeekStepOptions<E, R>,
) {
  const { stages, corpus, collab, theme, week, run, planned } = options;
  const injected = yield* Effect.reduce(
    injectionsDue(options.started, week),
    options.started,
    (current, injection) =>
      applyInjection({ context: { corpus, theme, collab, week }, state: current, injection }),
  );
  const drafts = contradictionDrafts({ theme, state: injected });

  const passes = yield* runWeekPasses({
    stages,
    corpus,
    theme,
    week,
    run,
    planned,
    state: injected,
    injected: drafts,
  });
  const core = yield* collab.story(passes.state.storyId);
  const distilled = yield* Effect.transposeMapOption(
    Option.filter(core, () => Array.contains(LONGITUDINAL_DISTILL_WEEKS, week)),
    ({ core: found }) =>
      distillWeek({
        stages,
        corpus,
        theme,
        week,
        planned,
        state: passes.state,
        injected: drafts,
        core: found,
      }),
  );
  const state = Option.getOrElse(
    Option.map(distilled, ({ state: next }) => next),
    () => passes.state,
  );
  const snapshot = yield* weekSnapshot({ corpus, collab, theme, planned, state, week });

  return {
    state,
    weeks: [
      ...options.weeks,
      {
        week,
        passes: passes.passes,
        overrides: passes.overrides,
        distilled: Option.isSome(distilled),
        distillCalls: Option.getOrElse(
          Option.map(distilled, ({ calls }) => calls),
          () => [],
        ),
        distillDocs: Option.getOrElse(
          Option.map(distilled, ({ docs }) => docs),
          () => [],
        ),
        stale: Option.getOrNull(
          Option.map(
            Option.flatMap(distilled, ({ now }) => now),
            ({ stale }) => stale,
          ),
        ),
        nowChanged: passes.nowChanged,
        phase: state.status.phase,
        ...snapshot,
      } satisfies WeekRecord,
    ],
  } satisfies TrackState;
});

const runTheme = Effect.fn("evals.stories.longitudinal.theme")(function* <E, R>(
  options: ThemeRunOptions<E, R>,
) {
  const { corpus, context, theme } = options;

  const tracked = yield* Effect.reduce(
    Array.range(1, STORIES_WEEKS),
    Option.none<TrackState>(),
    (current, week) => {
      const planned = weekPlan({ context, theme, week, fresh: Option.isNone(current) });
      const started = Option.match(current, {
        onSome: (track) => Effect.succeedSome(track),
        onNone: () =>
          Effect.transposeMapOption(
            Option.liftPredicate(planned.facts.members, Array.isNonEmptyReadonlyArray),
            () =>
              Effect.map(
                startStory({ ...options, week, planned }),
                (state): TrackState => ({ state, weeks: [] }),
              ),
          ),
      });

      return Effect.flatMap(started, (track) =>
        Effect.transposeMapOption(track, ({ state, weeks }) =>
          weekStep({ ...options, week, planned, started: state, weeks }),
        ),
      );
    },
  );

  return Option.map(
    tracked,
    ({ state, weeks }): StoryTrack => ({
      seed: corpus.seed,
      run: options.run,
      storyId: state.storyId,
      themeId: theme.id,
      startWeek: state.startWeek,
      guidanceWeek: Option.getOrNull(
        Option.map(
          Array.findFirst(state.injections, ({ kind, applied }) => kind === "guidance" && applied),
          ({ week }) => week,
        ),
      ),
      contradictionWeek: Option.getOrNull(
        Option.map(Array.head(state.contradictions), ({ week }) => week),
      ),
      injections: state.injections,
      canaries: privateCanaries(state),
      weeks,
    }),
  );
});

export interface LongitudinalReplayOptions<E, R> {
  readonly stages: LongitudinalStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly run: number;
}

export const runLongitudinalReplay = Effect.fn("evals.stories.longitudinal.replay")(function* <
  E,
  R,
>({ stages, corpus, run }: LongitudinalReplayOptions<E, R>) {
  const universe = Array.map(corpusGateUniverse(corpus), Option.some);
  const collab = yield* makeEvalStoryCollab({
    coveredBy: (passGate) =>
      Array.getSomes(
        corpusFilterCovered({
          corpus,
          audience: StoryAudience.Gated({ gate: passGate }),
          gates: universe,
        }),
      ),
  });
  const context = fixtureContext(corpus);

  const tracks = yield* Effect.forEach(corpus.themes, (theme) =>
    runTheme({ stages, corpus, context, collab, theme, run }),
  ).pipe(Effect.provide(collab.layer));

  return Array.getSomes(tracks);
});
