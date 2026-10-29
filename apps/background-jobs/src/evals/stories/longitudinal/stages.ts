import type {
  DistillTaskOptions,
  LongitudinalStages,
  WriterCall,
} from "#evals/stories/longitudinal/types";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import { AiObservability } from "@reintersect/effect/services";
import { Effect, Either, Ref } from "effect";
import { longitudinalOracleResult, ORACLE_DISTILL_MODEL } from "#evals/stories/longitudinal/oracle";
import { makeStoryUsageRecorder, NO_STORY_USAGE } from "#evals/stories/runs/recorder";
import { runStoryTask } from "#stories/task/run";
import { runWriterLoop } from "#stories/write/loop";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";
import { storyWriterAccess } from "#stories/write/writerAccess";

type StageEffect = ReturnType<typeof runWriterLoop> | ReturnType<typeof runStoryTask>;

export type LiveStageErrors = Effect.Effect.Error<StageEffect>;

export type LiveStageRequirements = Effect.Effect.Context<StageEffect>;

export interface LiveLongitudinalStagesOptions {
  readonly organizationId: string;
  readonly drainLog: Effect.Effect<WriterCall["rows"]>;
}

export const liveLongitudinalStages = ({
  organizationId,
  drainLog,
}: LiveLongitudinalStagesOptions): LongitudinalStages<LiveStageErrors, LiveStageRequirements> => ({
  name: "live",
  write: (fixture: WriterFixture) =>
    Effect.gen(function* () {
      const usage = yield* makeStoryUsageRecorder;
      const registry = yield* makeStoryEvidenceRegistry(fixture.built.ctx.evidence);
      const privateReads = yield* Ref.make(false);

      const { privacy } = storyWriterAccess({
        organizationId,
        audience: fixture.audience,
        pass: fixture.pass,
        circleSealed: false,
      });
      const result = yield* runWriterLoop({
        organizationId,
        built: fixture.built,
        registry,
        readTools: {},
        privacy,
        privateReads,
      }).pipe(Effect.provideService(AiObservability, usage.observability));
      const rows = yield* drainLog;
      const tokens = yield* usage.drain;

      return { result, rows, tokens } satisfies WriterCall;
    }),
  distill: <A, I>(options: DistillTaskOptions<A, I>) =>
    runStoryTask(options).pipe(
      Effect.map((solved) => Either.right(solved)),
      Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
      Effect.ensuring(drainLog),
    ),
});

export const ORACLE_LONGITUDINAL_STAGES: LongitudinalStages<never, never> = {
  name: "oracle",
  write: (fixture) =>
    Effect.succeed({
      result: longitudinalOracleResult(fixture),
      rows: [],
      tokens: NO_STORY_USAGE,
    }),
  distill: (options) =>
    Effect.succeed(
      Either.right({
        value: options.oracle,
        costUsd: 0,
        latencyMs: 0,
        repaired: false,
        model: ORACLE_DISTILL_MODEL,
      }),
    ),
};
