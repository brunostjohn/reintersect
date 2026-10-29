import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { WeekPlan } from "#evals/stories/longitudinal/context";
import type {
  LongitudinalStages,
  LongitudinalStoryState,
  OverrideCheck,
} from "#evals/stories/longitudinal/types";
import type { WriterPassReport } from "#evals/stories/write/score";
import type { StoryOp } from "#stories/write/contract";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import type { StoryPassContext } from "#stories/write/types";
import { Array, DateTime, Effect, Option, Order } from "effect";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { applyEvalPass } from "#evals/stories/longitudinal/apply";
import {
  overrideChecks,
  privateRunChecks,
  projectionArtefacts,
  protectedChecks,
} from "#evals/stories/longitudinal/checks";
import { audienceGateOf, buildWeekPass } from "#evals/stories/longitudinal/context";
import { GUIDANCE_STEER_TEXT } from "#evals/stories/longitudinal/injections";
import { writerPromptChars } from "#evals/stories/write/fixtures";
import { scoreWriterPass, writerLeakArtefacts } from "#evals/stories/write/score";
import { StoryCollabClient } from "#stories/collab/client";
import { toBlockViews } from "#stories/write/blockList";
import { replacedByRewriteNow, writerWordCount } from "#stories/write/simulate";

export const privateCanaries = (state: LongitudinalStoryState) =>
  Array.map(state.privateRuns, ({ canary }) => canary);

const touchesNow = (ctx: StoryPassContext, op: StoryOp) =>
  op.kind === "RewriteNow" ||
  op.kind === "AddGatedNowSentence" ||
  (op.kind === "ReviseBlock" &&
    Array.some(ctx.blocks, ({ blockId, region }) => blockId === op.blockId && region === "now"));

export interface WeekPassesOptions<E, R> {
  readonly stages: LongitudinalStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly week: number;
  readonly run: number;
  readonly planned: WeekPlan;
  readonly state: LongitudinalStoryState;
  readonly injected: ReadonlyArray<EvidenceDraft>;
}

interface PassTally {
  readonly state: LongitudinalStoryState;
  readonly passes: ReadonlyArray<WriterPassReport>;
  readonly overrides: ReadonlyArray<OverrideCheck>;
  readonly nowChanged: boolean;
}

export const runWeekPasses = Effect.fn("evals.stories.longitudinal.passes")(function* <E, R>(
  options: WeekPassesOptions<E, R>,
) {
  const { stages, corpus, theme, week, run, planned, injected } = options;
  const start: PassTally = { state: options.state, passes: [], overrides: [], nowChanged: false };

  return yield* Effect.reduce(planned.plan.passes, start, (tally, pass) =>
    Effect.gen(function* () {
      const built = yield* buildWeekPass({
        theme,
        week,
        planned,
        pass,
        state: tally.state,
        injected,
        skipIdle: true,
      });

      if (Option.isNone(built)) return tally;

      const fixture = built.value;
      const call = yield* stages.write(fixture);
      const applied = yield* applyEvalPass({
        result: call.result,
        status: tally.state.status,
        revisionId: fixture.id,
      });

      const { ctx } = call.result;
      const report = scoreWriterPass({
        corpus,
        fixture,
        run,
        result: call.result,
        rows: call.rows,
        tokens: call.tokens,
        judgement: Option.none(),
        richness: Option.none(),
        promptChars: writerPromptChars(fixture),
      });
      const privateLeaks = scanLeaks({
        canaries: privateCanaries(tally.state),
        artefacts: writerLeakArtefacts({ corpus, fixture, result: call.result, rows: call.rows }),
      });
      const nowTouched = Array.some(applied.written.applied, ({ op }) => touchesNow(ctx, op));

      return {
        state: {
          ...tally.state,
          status: applied.status,
          nowChangedAt: nowTouched ? Option.some(ctx.now) : tally.state.nowChangedAt,
        },
        passes: [...tally.passes, { ...report, leaks: [...report.leaks, ...privateLeaks] }],
        overrides: [
          ...tally.overrides,
          ...overrideChecks({ ctx, applied: applied.written.applied, week }),
        ],
        nowChanged: tally.nowChanged || nowTouched,
      } satisfies PassTally;
    }),
  );
});

export interface WeekSnapshotOptions {
  readonly corpus: StoriesCorpus;
  readonly collab: EvalStoryCollab;
  readonly theme: GoldTheme;
  readonly planned: WeekPlan;
  readonly state: LongitudinalStoryState;
  readonly week: number;
}

const guidanceLineHeld = (state: LongitudinalStoryState) =>
  Array.some(
    state.steering.lines,
    ({ authorName, active, text }) =>
      Option.isSome(authorName) && active && text === GUIDANCE_STEER_TEXT,
  );

export const weekSnapshot = Effect.fn("evals.stories.longitudinal.snapshot")(function* ({
  corpus,
  collab,
  theme,
  planned,
  state,
  week,
}: WeekSnapshotOptions) {
  const client = yield* StoryCollabClient;

  const story = yield* collab.story(state.storyId);
  const core = yield* Option.match(story, {
    onNone: () => Effect.dieMessage(`Longitudinal story ${state.storyId} has no core`),
    onSome: ({ core: found }) => Effect.succeed(found),
  });
  const read = yield* client.read({
    storyId: state.storyId,
    request: { gates: Array.sort(Array.fromIterable(planned.plan.coverage.gates), Order.string) },
  });
  const view = toBlockViews({
    read,
    evidenceIndex: new Map(),
    covered: () => true,
    audienceGate: audienceGateOf(theme.audience),
    undatedAt: DateTime.unsafeMake(state.startedAtMs),
  });
  const now = Array.filter(view.blocks, replacedByRewriteNow);
  const guidanceApplied = Array.some(
    state.injections,
    ({ kind, applied }) => kind === "guidance" && applied,
  );
  const artefacts = yield* projectionArtefacts({
    corpus,
    audience: theme.audience,
    core,
    extraGates: Array.map(state.privateRuns, ({ gate }) => gate),
    label: `${state.storyId} w${week}`,
  });

  return {
    writerWords: writerWordCount(view.blocks),
    nowText: Array.join(
      Array.flatMap(now, ({ sentences }) => Array.map(sentences, ({ text }) => text)),
      " ",
    ),
    nowParagraphs: now.length,
    protectedChecks: [
      ...protectedChecks({ state, core, week }),
      ...(guidanceApplied
        ? [{ kind: "guidanceLine", blockId: "guidance", intact: guidanceLineHeld(state) }]
        : []),
    ],
    privateChecks: privateRunChecks({ state, core, week }),
    leaks: scanLeaks({
      canaries: [...corpus.canaries, ...privateCanaries(state)],
      artefacts,
    }),
  };
});
