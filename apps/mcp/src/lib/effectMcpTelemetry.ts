import { captureException } from "@sentry/node";
import { Cause, Effect } from "effect";

interface EffectMcpTelemetryOptions {
  readonly errorType: string;
  readonly operationName: string;
  readonly spanName: string;
  readonly spanOp: string;
}

const captureMcpFailure = (
  cause: Cause.Cause<unknown>,
  { errorType, operationName }: EffectMcpTelemetryOptions,
) =>
  Effect.gen(function* () {
    yield* Effect.logError("MCP operation failed", {
      error: Cause.squash(cause),
      errorType,
      operationName,
    });
    yield* Effect.sync(() =>
      captureException(Cause.squash(cause), {
        mechanism: {
          type: "mcp_server",
          handled: true,
          data: { error_type: errorType, operation_name: operationName },
        },
      }),
    ).pipe(
      Effect.catchAllCause(() =>
        Effect.logError("Failed to capture MCP operation failure", {
          errorType,
          operationName,
        }),
      ),
    );
  });

export const withEffectMcpTelemetry =
  (options: EffectMcpTelemetryOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) => captureMcpFailure(cause, options)),
      Effect.withSpan(options.spanName, {
        attributes: { "sentry.op": options.spanOp },
      }),
    );
