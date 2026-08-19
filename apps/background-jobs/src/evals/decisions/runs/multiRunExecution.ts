import { Effect, Either, Option } from "effect";

export interface PipelinedExtractionRun<A> {
  readonly run: number;
  readonly result: A;
}

export type PipelinedJudgeRun<A> =
  | { readonly run: number; readonly status: "completed"; readonly result: A }
  | { readonly run: number; readonly status: "failed"; readonly error: string };

export interface PipelinedDecisionExecutionOptions<ExtractionRun, JudgeRun, Error, Requirements> {
  readonly runs: number;
  readonly extract: (run: number) => Effect.Effect<ExtractionRun, Error, Requirements>;
  readonly judge?: (
    run: number,
    extraction: ExtractionRun,
  ) => Effect.Effect<JudgeRun, Error, Requirements>;
}

interface PipelinedDecisionExecutionState<ExtractionRun, JudgeRun> {
  readonly run: number;
  readonly currentExtraction: ExtractionRun;
  readonly extractionRuns: ReadonlyArray<PipelinedExtractionRun<ExtractionRun>>;
  readonly judgeRuns: ReadonlyArray<PipelinedJudgeRun<JudgeRun>>;
}

export interface PipelinedDecisionExecutionResult<ExtractionRun, JudgeRun> {
  readonly extractionRuns: ReadonlyArray<PipelinedExtractionRun<ExtractionRun>>;
  readonly judgeRuns: ReadonlyArray<PipelinedJudgeRun<JudgeRun>>;
}

export const executePipelinedDecisionRuns = Effect.fn("evals.decisions.multiRun.executePipeline")(
  function* <ExtractionRun, JudgeRun, Error, Requirements>({
    runs,
    extract,
    judge,
  }: PipelinedDecisionExecutionOptions<ExtractionRun, JudgeRun, Error, Requirements>) {
    if (runs === 0) {
      return {
        extractionRuns: [],
        judgeRuns: [],
      } satisfies PipelinedDecisionExecutionResult<ExtractionRun, JudgeRun>;
    }

    const firstExtraction = yield* extract(1);
    const loop = (
      currentState: PipelinedDecisionExecutionState<ExtractionRun, JudgeRun>,
    ): Effect.Effect<
      PipelinedDecisionExecutionState<ExtractionRun, JudgeRun>,
      Error,
      Requirements
    > => {
      if (currentState.run > runs) {
        return Effect.succeed(currentState);
      }

      const judgeResult =
        judge === undefined
          ? Effect.succeed(Option.none<PipelinedJudgeRun<JudgeRun>>())
          : judge(currentState.run, currentState.currentExtraction).pipe(
              Effect.either,
              Effect.map(
                Either.match({
                  onLeft: (error) =>
                    Option.some({
                      run: currentState.run,
                      status: "failed" as const,
                      error: String(error),
                    }),
                  onRight: (result) =>
                    Option.some({
                      run: currentState.run,
                      status: "completed" as const,
                      result,
                    }),
                }),
              ),
            );
      const nextExtraction =
        currentState.run < runs
          ? extract(currentState.run + 1).pipe(Effect.map(Option.some))
          : Effect.succeed(Option.none<ExtractionRun>());

      return Effect.all([judgeResult, nextExtraction], { concurrency: 2 }).pipe(
        Effect.flatMap(([judged, next]) =>
          loop({
            run: currentState.run + 1,
            currentExtraction: Option.getOrElse(next, () => currentState.currentExtraction),
            extractionRuns: Option.isSome(next)
              ? [...currentState.extractionRuns, { run: currentState.run + 1, result: next.value }]
              : currentState.extractionRuns,
            judgeRuns: Option.isSome(judged)
              ? [...currentState.judgeRuns, judged.value]
              : currentState.judgeRuns,
          }),
        ),
      );
    };

    const state = yield* loop({
      run: 1,
      currentExtraction: firstExtraction,
      extractionRuns: [{ run: 1, result: firstExtraction }],
      judgeRuns: [],
    });

    return {
      extractionRuns: state.extractionRuns,
      judgeRuns: state.judgeRuns,
    } satisfies PipelinedDecisionExecutionResult<ExtractionRun, JudgeRun>;
  },
);
