import type { Tool as AiSdkTool } from "ai";
import { Effect, Either, Match, Option, Schema } from "effect";
import { TOOL_TIMEOUT, toolExecutionFailure } from "./ledgerTools";

const READ_TIMEOUT_MESSAGE =
  "This read did not answer within 20 seconds, so it returned nothing. Answer from what you already have, or try a narrower read.";

class ReadToolCallError extends Schema.TaggedError<ReadToolCallError>()("ReadToolCallError", {
  cause: Schema.Defect,
}) {}

type ToolExecute = NonNullable<AiSdkTool["execute"]>;
type ToolExecuteParams = Parameters<ToolExecute>[0];
type ToolExecuteOptions = Parameters<ToolExecute>[1];

type RunReadPromise = <A, E>(
  effect: Effect.Effect<A, E>,
  options?: { readonly signal?: AbortSignal },
) => Promise<A>;

interface WithReadTimeoutOptions {
  readonly original: AiSdkTool;
  readonly runPromise: RunReadPromise;
}

export const withReadTimeout = ({ original, runPromise }: WithReadTimeoutOptions): AiSdkTool =>
  Option.match(Option.fromNullable(original.execute), {
    onNone: () => original,
    onSome: (execute) => ({
      ...original,
      execute: async (params: ToolExecuteParams, options: ToolExecuteOptions) =>
        Either.getOrThrowWith(
          await runPromise(
            Effect.tryPromise({
              try: (signal) =>
                Promise.resolve<unknown>(
                  execute.call(original, params, { ...options, abortSignal: signal }),
                ),
              catch: (cause) => new ReadToolCallError({ cause }),
            }).pipe(Effect.timeout(TOOL_TIMEOUT), Effect.either),
            { signal: options.abortSignal },
          ),
          (error) =>
            Match.valueTags(error, {
              TimeoutException: () => toolExecutionFailure(READ_TIMEOUT_MESSAGE),
              ReadToolCallError: ({ cause }) => cause,
            }),
        ),
    }),
  });
