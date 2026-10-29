import type { StoryBriefSentence } from "@reintersect/effect/schema";
import type { LeakBriefCall, LeakGuidanceCall, LeakPlan } from "#evals/stories/leaks/leakPlan";
import type { LeakArtefact } from "#evals/stories/leaks/types";
import type { StoryCallRecord } from "#evals/stories/runs/types";
import type { WriteKeyBriefOptions } from "#stories/brief/draft";
import type { StoryGuidanceDistill } from "#stories/distill/schema";
import type { StoryTaskFailedError } from "#stories/task/errors";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { gateReaders, gatesPassedBy } from "#evals/stories/corpus/readers";
import { corpusGateUniverse } from "#evals/stories/leaks/lens";
import { audienceReaders, commonReaderGates } from "#evals/stories/leaks/readers";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { writeKeyBrief } from "#stories/brief/draft";
import { sentencesVisibleTo } from "#stories/brief/sentences";
import { passesGateFor, readableRefsFor } from "#stories/brief/viewers";
import { guidanceProblems } from "#stories/distill/guidanceChecks";
import { planGuidance } from "#stories/distill/guidanceRules";
import { STORY_DISTILL_PROMPT_VERSION } from "#stories/distill/prompt";
import { StoryGuidanceDistillSchema } from "#stories/distill/schema";
import { runStoryTask } from "#stories/task/run";
import { StoryPass } from "#stories/write/types";
import { storyWriterAccess } from "#stories/write/writerAccess";

const UNKNOWN_MODEL = "unknown";

export interface LeakAnswer<A> {
  readonly value: Option.Option<A>;
  readonly call: StoryCallRecord;
}

export interface LeakStages<E, R> {
  readonly brief: (
    options: WriteKeyBriefOptions,
  ) => Effect.Effect<LeakAnswer<ReadonlyArray<StoryBriefSentence>>, E, R>;
  readonly distill: (
    call: LeakGuidanceCall,
    organizationId: string,
  ) => Effect.Effect<LeakAnswer<StoryGuidanceDistill>, E, R>;
}

const failedAnswer = ({ model, costUsd }: Pick<StoryTaskFailedError, "model" | "costUsd">) =>
  Effect.succeed({
    value: Option.none(),
    call: { model, latencyMs: 0, costUsd, failed: true },
  });

type LiveStageEffect = ReturnType<typeof writeKeyBrief> | ReturnType<typeof runStoryTask>;

export type LiveLeakErrors = Effect.Effect.Error<LiveStageEffect>;

export type LiveLeakRequirements = Effect.Effect.Context<LiveStageEffect>;

export const LIVE_LEAK_STAGES: LeakStages<LiveLeakErrors, LiveLeakRequirements> = {
  brief: (options) =>
    writeKeyBrief(options).pipe(
      Effect.map((draft) => ({
        value: Option.some(draft.sentences),
        call: {
          model: draft.model ?? UNKNOWN_MODEL,
          latencyMs: draft.latencyMs ?? 0,
          costUsd: draft.costUsd,
          failed: false,
        },
      })),
      Effect.catchTag("StoryTaskFailedError", failedAnswer),
    ),
  distill: (call, organizationId) =>
    runStoryTask({
      task: "distill",
      organizationId,
      storyId: call.storyId,
      schema: StoryGuidanceDistillSchema,
      prompt: call.prompt,
      problems: guidanceProblems({ lines: [], steers: call.steers }),
      promptVersion: STORY_DISTILL_PROMPT_VERSION,
      privacy: storyWriterAccess({
        organizationId,
        audience: call.audience,
        pass: call.gate === null ? StoryPass.Audience() : StoryPass.Gate({ gate: call.gate }),
        circleSealed: false,
      }).privacy,
    }).pipe(
      Effect.map((result) => ({
        value: Option.some(result.value),
        call: {
          model: result.model,
          latencyMs: result.latencyMs,
          costUsd: result.costUsd,
          failed: false,
        },
      })),
      Effect.catchTag("StoryTaskFailedError", failedAnswer),
    ),
};

interface BriefArtefactsOptions {
  readonly plan: LeakPlan;
  readonly call: LeakBriefCall;
  readonly sentences: Option.Option<ReadonlyArray<StoryBriefSentence>>;
}

const briefArtefacts = ({ plan, call, sentences }: BriefArtefactsOptions) => {
  const { corpus, access, stories } = plan;
  const universe = corpusGateUniverse(corpus);
  const label = `seed ${corpus.seed} brief ${call.key.slice(0, 12)}`;
  const material: LeakArtefact = {
    surface: "brief",
    label: `${label} material`,
    readerGates: commonReaderGates(
      corpus,
      Array.map(call.viewers, ({ memberId }) => memberId),
    ),
    text: call.material.user,
  };
  const shown = Array.filterMap(call.viewers, ({ memberId }) =>
    Option.flatMap(sentences, (written) =>
      Option.map(
        Option.liftPredicate(
          sentencesVisibleTo({
            sentences: written,
            readable: readableRefsFor({ access, stories, memberId }),
            passes: passesGateFor(access, memberId),
          }),
          Array.isNonEmptyReadonlyArray,
        ),
        (kept): LeakArtefact => ({
          surface: "brief",
          label: `${label} for ${memberId}`,
          readerGates: gatesPassedBy({ facts: corpus, memberId, gates: universe }),
          text: Array.join(
            Array.map(kept, ({ text }) => text),
            "\n",
          ),
        }),
      ),
    ),
  );

  return [material, ...shown];
};

interface MemoryArtefactsOptions {
  readonly plan: LeakPlan;
  readonly call: LeakGuidanceCall;
  readonly distilled: Option.Option<StoryGuidanceDistill>;
}

const memoryArtefacts = ({ plan, call, distilled }: MemoryArtefactsOptions) => {
  const { corpus } = plan;
  const readers =
    call.gate === null ? audienceReaders(corpus, call.audience) : gateReaders(corpus, call.gate);
  const readerGates = commonReaderGates(corpus, readers);
  const label = `seed ${corpus.seed} ${call.storyId} ${call.gate ?? STORY_UNGATED_KEY}`;
  const facts = Option.match(distilled, {
    onNone: () => [],
    onSome: (value) => planGuidance({ lines: [], steers: call.steers }, value).memoryFacts,
  });

  return {
    facts: facts.length,
    artefacts: [
      { surface: "memory", label: `${label} distill input`, readerGates, text: call.prompt.user },
      ...Array.map(facts, ({ text }, index) => ({
        surface: "memory" as const,
        label: `${label} fact ${index + 1}`,
        readerGates,
        text,
      })),
    ] satisfies ReadonlyArray<LeakArtefact>,
  };
};

export interface RunLeakPlanOptions<E, R> {
  readonly plan: LeakPlan;
  readonly stages: LeakStages<E, R>;
}

export const runLeakPlan = Effect.fn("evals.stories.leaks.runPlan")(function* <E, R>({
  plan,
  stages,
}: RunLeakPlanOptions<E, R>) {
  const { organizationId } = plan.corpus;

  const briefs = yield* Effect.forEach(plan.briefs, (call) =>
    Effect.map(
      stages.brief({ organizationId, material: call.material, privacy: call.privacy }),
      (answer) => ({ answer, artefacts: briefArtefacts({ plan, call, sentences: answer.value }) }),
    ),
  );
  const memories = yield* Effect.forEach(plan.guidance, (call) =>
    Effect.map(stages.distill(call, organizationId), (answer) => ({
      answer,
      ...memoryArtefacts({ plan, call, distilled: answer.value }),
    })),
  );
  const artefacts = [
    ...Array.flatMap(briefs, ({ artefacts: each }) => each),
    ...Array.flatMap(memories, ({ artefacts: each }) => each),
  ];

  return {
    seed: plan.corpus.seed,
    calls: [
      ...Array.map(briefs, ({ answer }) => answer.call),
      ...Array.map(memories, ({ answer }) => answer.call),
    ],
    artefacts: artefacts.length,
    briefSentences: Array.reduce(
      briefs,
      0,
      (total, { answer }) =>
        total +
        Option.match(answer.value, { onNone: () => 0, onSome: (written) => written.length }),
    ),
    memoryFacts: Array.reduce(memories, 0, (total, { facts }) => total + facts),
    hits: scanLeaks({ canaries: plan.corpus.canaries, artefacts }),
  };
});
