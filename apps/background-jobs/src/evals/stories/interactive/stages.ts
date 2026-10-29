import type {
  InteractiveStages,
  SegmentAnswer,
  SegmentRequest,
  SteerRequest,
} from "#evals/stories/interactive/types";
import { Array, Effect, Either, Option, Ref } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { judgeAdherence } from "#evals/stories/interactive/adherence";
import { finishSegment } from "#stories/interactive/segmentCommit";
import { streamSegment } from "#stories/interactive/segmentStream";
import { addCostUsd } from "#stories/model/cost";
import { loadStoryTaskRoute } from "#stories/model/routes";
import { runStoryTask } from "#stories/task/run";
import { asSentence } from "#stories/write/evidence/excerpt";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";

export const INTERACTIVE_ORACLE_MODEL = "oracle/newest-evidence-or-same-passage";

const ORACLE_MAX_WORDS = 18;

type LiveEffect =
  | ReturnType<typeof streamSegment>
  | ReturnType<typeof finishSegment>
  | ReturnType<typeof runStoryTask>
  | ReturnType<typeof judgeAdherence>;

export type LiveInteractiveErrors = Effect.Effect.Error<LiveEffect>;

export type LiveInteractiveRequirements = Effect.Effect.Context<LiveEffect>;

const FAILED_SEGMENT: SegmentAnswer = {
  paragraphs: [],
  firstFrameAt: Option.none(),
  costUsd: null,
  model: "none",
  failed: true,
  voiceRewritten: false,
};

const liveSegment = (request: SegmentRequest) =>
  Effect.gen(function* () {
    const route = yield* loadStoryTaskRoute("segment");
    const registry = yield* makeStoryEvidenceRegistry(request.ctx.evidence);
    const privateReads = yield* Ref.make(false);

    const drafted = yield* streamSegment({
      organizationId: request.organizationId,
      storyId: request.storyId,
      route,
      prompt: request.prompt,
      readTools: {},
      temperature: Option.none(),
      scope: { evidence: registry.evidence, covered: request.ctx.covered },
      privacy: request.privacy,
      privateReads,
      frame: request.frame,
    }).pipe(withAiPrivacyWhen(request.privacy));
    const finished = yield* finishSegment({
      run: request.run,
      drafted,
      ctx: request.ctx,
      promptOptions: request.promptOptions,
      privacy: request.privacy,
    }).pipe(withAiPrivacyWhen(request.privacy));

    return Option.match(finished, {
      onNone: () => ({ ...FAILED_SEGMENT, model: drafted.model }),
      onSome: (done): SegmentAnswer => ({
        paragraphs: done.paragraphs,
        firstFrameAt: drafted.firstFrameAt,
        costUsd: Option.getOrNull(addCostUsd(drafted.costUsd, done.costUsd)),
        model: drafted.model,
        failed: false,
        voiceRewritten: done.voiceRewritten,
      }),
    });
  }).pipe(Effect.catchTag("StoryModelCallError", () => Effect.succeed(FAILED_SEGMENT)));

const liveSteer = ({ options }: SteerRequest) =>
  runStoryTask(options).pipe(
    Effect.map((solved) => Either.right(solved)),
    Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
  );

export const LIVE_INTERACTIVE_STAGES: InteractiveStages<
  LiveInteractiveErrors,
  LiveInteractiveRequirements
> = {
  name: "live",
  segment: liveSegment,
  steer: liveSteer,
  adherence: judgeAdherence,
};

const oracleSentence = (excerpt: string) =>
  asSentence(
    Array.join(
      Array.take(
        Array.filter(excerpt.split(/\s+/u), (word) => word !== ""),
        ORACLE_MAX_WORDS,
      ),
      " ",
    ).replace(/[\s,;:.!?…]+$/u, ""),
  );

export const ORACLE_INTERACTIVE_STAGES: InteractiveStages<never, never> = {
  name: "oracle",
  segment: ({ ctx }) =>
    Effect.succeed(
      Option.match(Option.fromNullable(ctx.evidence.get("e1")), {
        onNone: () => ({ ...FAILED_SEGMENT, failed: false, model: INTERACTIVE_ORACLE_MODEL }),
        onSome: (entry): SegmentAnswer => ({
          paragraphs: [{ sentences: [{ text: oracleSentence(entry.excerpt), cite: [entry.key] }] }],
          firstFrameAt: Option.none(),
          costUsd: 0,
          model: INTERACTIVE_ORACLE_MODEL,
          failed: false,
          voiceRewritten: false,
        }),
      }),
    ),
  steer: ({ oracle }) =>
    Effect.succeed(
      Either.right({
        value: oracle,
        costUsd: 0,
        latencyMs: 0,
        repaired: false,
        model: INTERACTIVE_ORACLE_MODEL,
      }),
    ),
  adherence: () =>
    Effect.succeed({
      verdict: Option.some("followed" as const),
      costUsd: 0,
      latencyMs: 0,
      failed: false,
    }),
};
