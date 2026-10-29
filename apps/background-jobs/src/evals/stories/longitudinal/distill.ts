import type { Node } from "@tiptap/pm/model";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { WeekPlan } from "#evals/stories/longitudinal/context";
import type { LongitudinalStages, LongitudinalStoryState } from "#evals/stories/longitudinal/types";
import type { GuidanceGate, HistoryEra, NowCheck } from "#stories/distill/types";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Either, HashMap, HashSet, Option, Order } from "effect";
import { gateReaders } from "#evals/stories/corpus/readers";
import { applyEvalPass } from "#evals/stories/longitudinal/apply";
import { buildWeekPass, weekEndMs } from "#evals/stories/longitudinal/context";
import {
  callOf,
  type DistillCall,
  type DistillDocReport,
  docGates,
  oracleEras,
  oracleGuidance,
} from "#evals/stories/longitudinal/distillParts";
import { applyGuidancePlan, guidanceGates } from "#evals/stories/longitudinal/steering";
import { STORY_DISTILL_FOLD_SUMMARY } from "#stories/distill/doc";
import { eraProblems } from "#stories/distill/eraChecks";
import { eraFoldOps, historyEras } from "#stories/distill/eras";
import { guidanceProblems } from "#stories/distill/guidanceChecks";
import { planGuidance } from "#stories/distill/guidanceRules";
import { citationCleanupOps } from "#stories/distill/hygiene";
import { checkNow } from "#stories/distill/now";
import {
  STORY_DISTILL_PROMPT_VERSION,
  STORY_GUIDANCE_DISTILL_INSTRUCTIONS,
  STORY_HISTORY_ERAS_INSTRUCTIONS,
} from "#stories/distill/prompt";
import { erasUser, guidanceUser } from "#stories/distill/render";
import { StoryGuidanceDistillSchema, StoryHistoryErasSchema } from "#stories/distill/schema";
import { NOTHING_APPLIED } from "#stories/write/apply";
import { STORY_UPDATE_MAX_OPS } from "#stories/write/contract";
import { passGateKey } from "#stories/write/cursor";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { readerSets } from "#stories/write/passes";
import { simulateOps } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";
import { finalizeVoice, validateUpdate } from "#stories/write/validate/index";
import { storyWriterAccess } from "#stories/write/writerAccess";

const NO_DEAD_CITES = HashSet.empty<string>();

const guidancePrompt = (title: string, { lines, steers }: GuidanceGate) => ({
  instructions: STORY_GUIDANCE_DISTILL_INSTRUCTIONS,
  user: guidanceUser({ title, lines, steers }),
});

const erasPrompt = (title: string, eras: ReadonlyArray<HistoryEra>) => ({
  instructions: STORY_HISTORY_ERAS_INSTRUCTIONS,
  user: erasUser({ title, eras }),
});

export interface DistillWeekOptions<E, R> {
  readonly stages: LongitudinalStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly week: number;
  readonly planned: WeekPlan;
  readonly state: LongitudinalStoryState;
  readonly injected: ReadonlyArray<EvidenceDraft>;
  readonly core: Node;
}

const distillGuidance = <E, R>(options: DistillWeekOptions<E, R>) => {
  const { stages, corpus, theme, week, state } = options;
  const at = DateTime.unsafeMake(weekEndMs(corpus, week));

  return Effect.reduce(
    guidanceGates(state.steering),
    { steering: state.steering, calls: Array.empty<DistillCall>() },
    (current, guidance) =>
      Effect.map(
        stages.distill({
          task: "distill",
          organizationId: corpus.organizationId,
          storyId: state.storyId,
          schema: StoryGuidanceDistillSchema,
          prompt: guidancePrompt(theme.title, guidance),
          problems: guidanceProblems({ lines: guidance.lines, steers: guidance.steers }),
          promptVersion: STORY_DISTILL_PROMPT_VERSION,
          privacy: storyWriterAccess({
            organizationId: corpus.organizationId,
            audience: theme.audience,
            pass:
              guidance.gate === null
                ? StoryPass.Audience()
                : StoryPass.Gate({ gate: guidance.gate }),
            circleSealed: false,
          }).privacy,
          oracle: oracleGuidance(guidance),
        }),
        (answer) => ({
          steering: Either.match(answer, {
            onLeft: () => current.steering,
            onRight: ({ value }) =>
              applyGuidancePlan({
                steering: current.steering,
                guidance,
                plan: planGuidance({ lines: guidance.lines, steers: guidance.steers }, value),
                at,
              }),
          }),
          calls: [
            ...current.calls,
            callOf({
              kind: "guidance",
              gateKey: guidance.gate ?? STORY_UNGATED_KEY,
              prompt: guidancePrompt(theme.title, guidance),
              answer,
            }),
          ],
        }),
      ),
  );
};

interface DistillPassOptions<E, R> extends DistillWeekOptions<E, R> {
  readonly pass: StoryPass;
}

const distillDocPass = Effect.fn("evals.stories.longitudinal.distillPass")(function* <E, R>(
  options: DistillPassOptions<E, R>,
) {
  const { stages, corpus, theme, week, planned, state, injected, pass } = options;
  const gateKey = passGateKey(pass);
  const built = yield* buildWeekPass({
    theme,
    week,
    planned,
    pass,
    state,
    injected,
    skipIdle: false,
  });

  if (Option.isNone(built)) return Option.none();

  const fixture = built.value;
  const { ctx } = fixture.built;
  const eras = historyEras({ ctx, dead: NO_DEAD_CITES });
  const answer = yield* Effect.transposeMapOption(
    Option.liftPredicate(eras, Array.isNonEmptyReadonlyArray),
    (present) =>
      stages.distill({
        task: "distill",
        organizationId: corpus.organizationId,
        storyId: state.storyId,
        schema: StoryHistoryErasSchema,
        prompt: erasPrompt(theme.title, present),
        problems: eraProblems(present),
        promptVersion: STORY_DISTILL_PROMPT_VERSION,
        privacy: storyWriterAccess({
          organizationId: corpus.organizationId,
          audience: theme.audience,
          pass,
          circleSealed: false,
        }).privacy,
        oracle: oracleEras(present),
      }),
  );
  const foldOps = Option.match(answer, {
    onNone: () => [],
    onSome: Either.match({ onLeft: () => [], onRight: ({ value }) => eraFoldOps(eras, value) }),
  });
  const folded = HashSet.fromIterable(
    Array.flatMap(foldOps, (op) => (op.kind === "FoldHistory" ? op.blockIds : [])),
  );
  const ops = Array.take(
    [
      ...foldOps,
      ...Array.map(citationCleanupOps({ ctx, dead: NO_DEAD_CITES, skip: folded }), ({ op }) => op),
    ],
    STORY_UPDATE_MAX_OPS,
  );
  const checked = validateUpdate(ctx, { ops, summary: STORY_DISTILL_FOLD_SUMMARY });
  const voiced = finalizeVoice({ ops: checked.ops, summary: STORY_DISTILL_FOLD_SUMMARY });
  const solved = Option.flatMap(answer, Either.getRight);
  const result: StoryWriterPassResult = {
    outcome: StoryWriterOutcome.Submitted({
      ops: voiced.ops,
      drops: checked.drops,
      problems: checked.problems,
      summary: voiced.summary,
    }),
    ctx,
    costUsd: Option.getOrNull(
      Option.flatMap(solved, ({ costUsd }) => Option.fromNullable(costUsd)),
    ),
    latencyMs: Option.getOrElse(
      Option.map(solved, ({ latencyMs }) => latencyMs),
      () => 0,
    ),
    steps: 1,
    toolCalls: 0,
    repaired: Option.exists(solved, ({ repaired }) => repaired),
    model: Option.getOrElse(
      Option.map(solved, ({ model }) => model),
      () => "none",
    ),
    promptVersion: STORY_DISTILL_PROMPT_VERSION,
  };

  const applied = yield* Effect.transposeMapOption(
    Option.liftPredicate(voiced.ops, Array.isNonEmptyReadonlyArray),
    () =>
      applyEvalPass({
        result,
        status: state.status,
        revisionId: `distill-${state.storyId}-w${week}-${gateKey}`,
      }),
  );
  const written = Option.getOrElse(
    Option.map(applied, (each) => each.written),
    () => NOTHING_APPLIED,
  );

  return Option.some({
    pass,
    fixture,
    written,
    calls: Array.map(Option.toArray(answer), (each) =>
      callOf({ kind: "eras", gateKey, prompt: erasPrompt(theme.title, eras), answer: each }),
    ),
    report: {
      gateKey,
      eras: eras.length,
      folded: Array.filter(written.applied, ({ op }) => op.kind === "FoldHistory").length,
      dropped: ops.length - voiced.ops.length,
    } satisfies DistillDocReport,
  });
});

export const distillWeek = Effect.fn("evals.stories.longitudinal.distill")(function* <E, R>(
  options: DistillWeekOptions<E, R>,
) {
  const guidance = yield* distillGuidance(options);
  const state = { ...options.state, steering: guidance.steering };
  const covered = options.planned.plan.coverage.gates;
  const privateGates = Array.filter(docGates(options.core), (gate) => !HashSet.has(covered, gate));
  const readerKeys = HashMap.fromIterable(
    Array.map(
      privateGates,
      (gate) =>
        [
          gate,
          Array.join(
            Array.sort(Array.dedupe(gateReaders(options.corpus, gate)), Order.string),
            ",",
          ),
        ] as const,
    ),
  );
  const passes = [
    StoryPass.Audience(),
    ...Array.map(readerSets(privateGates, readerKeys), (gates) => StoryPass.Readers({ gates })),
  ];

  const docs = Array.getSomes(
    yield* Effect.forEach(passes, (pass) => distillDocPass({ ...options, state, pass })),
  );

  const now = Option.map(
    Array.findFirst(docs, ({ pass }) => StoryPass.$is("Audience")(pass)),
    ({ fixture, written }): NowCheck => {
      const { ctx, lastActivityAt } = fixture.built;

      return checkNow({
        report: {
          pass: ctx.pass,
          before: ctx.blocks,
          after: simulateOps({
            blocks: ctx.blocks,
            ops: Array.map(written.applied, ({ index, op }) => ({ index, op })),
            pass: ctx.pass,
          }),
          applied: written,
          erasFolded: 0,
          citationsRemoved: 0,
          costUsd: null,
          lastActivityAt,
        },
        nowChangedAt: state.nowChangedAt,
        now: ctx.now,
      });
    },
  );

  return {
    state,
    calls: [...guidance.calls, ...Array.flatMap(docs, ({ calls }) => calls)],
    docs: Array.map(docs, ({ report }) => report),
    now,
  };
});
