import { Effect, Option } from "effect";
import { type ComposioCauseType, ComposioError } from "#errors/index";

export const wrapComposioAsync = <T>(
  spanName: string,
  fn: (signal: AbortSignal) => Promise<T>,
  cause: ComposioCauseType,
  message = "Failed to create composio session",
) =>
  Effect.tryPromise({
    try: (signal) => fn(signal),
    catch: (error) =>
      new ComposioError({
        cause: new cause({
          message: message,
          originalError: Option.some(error),
        }),
      }),
  }).pipe(Effect.withSpan(`composio.${spanName}`));
