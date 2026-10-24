import type { PrismaService } from "@reintersect/database";
import type { Tool } from "ai";
import { Duration, Effect, Either, identity, Option, Schema } from "effect";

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

export const toolExecutionFailure = (message: string) =>
  Object.assign(
    new Error(
      JSON.stringify({ error: { _tag: "ToolExecutionFailedError", guidance: message, message } }),
    ),
    { name: "" },
  );

export const runTool = ({ execute, params, options }: RunToolOptions) =>
  Effect.tryPromise({
    try: (signal) => Promise.resolve<unknown>(execute(params, { ...options, abortSignal: signal })),
    catch: (cause) => new LedgerToolCallError({ cause }),
  }).pipe(Effect.timeout(TOOL_TIMEOUT), Effect.either);

export type ToolCallOutcome = Effect.Effect.Success<ReturnType<typeof runTool>>;

export const executeTool: LedgerCall = ({ execute, params, options }) =>
  Effect.tryPromise({
    try: (signal) => Promise.resolve<unknown>(execute(params, { ...options, abortSignal: signal })),
    catch: identity,
  }).pipe(Effect.either);

export interface GateLedgerCallOptions {
  readonly refusal: Effect.Effect<Option.Option<string>, unknown>;
  readonly ledgerCall: LedgerCall;
}

export const gateLedgerCall =
  ({ refusal, ledgerCall }: GateLedgerCallOptions): LedgerCall =>
  (call) =>
    Effect.flatMap(
      refusal,
      Option.match({
        onNone: () => ledgerCall(call),
        onSome: (message) => Effect.succeed(Either.left(toolExecutionFailure(message))),
      }),
    );
