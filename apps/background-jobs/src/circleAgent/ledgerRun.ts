import type { PrismaService } from "@reintersect/database";
import type { Tool } from "ai";
import { Duration, Effect, type Either, Schema } from "effect";

export const TOOL_TIMEOUT = Duration.seconds(20);

class LedgerToolCallError extends Schema.TaggedError<LedgerToolCallError>()("LedgerToolCallError", {
  cause: Schema.Defect,
}) {}

type ToolExecute = NonNullable<Tool["execute"]>;

export type ToolExecuteParams = Parameters<ToolExecute>[0];

export type ToolExecuteOptions = Parameters<ToolExecute>[1];

export interface RunToolOptions {
  readonly execute: ToolExecute;
  readonly params: ToolExecuteParams;
  readonly options: ToolExecuteOptions;
}

export type LedgerCall = (
  call: RunToolOptions,
) => Effect.Effect<Either.Either<unknown, unknown>, unknown, PrismaService>;

export const runTool = ({ execute, params, options }: RunToolOptions) =>
  Effect.tryPromise({
    try: (signal) => Promise.resolve<unknown>(execute(params, { ...options, abortSignal: signal })),
    catch: (cause) => new LedgerToolCallError({ cause }),
  }).pipe(Effect.timeout(TOOL_TIMEOUT), Effect.either);

export type ToolCallOutcome = Effect.Effect.Success<ReturnType<typeof runTool>>;
