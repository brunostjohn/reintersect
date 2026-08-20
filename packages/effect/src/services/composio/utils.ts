import { Effect, Option, Schema } from "effect";
import { type ComposioCauseType, ComposioError } from "#errors/index";

const decodeStatusCodeFailure = Schema.decodeUnknownOption(
  Schema.Struct({ statusCode: Schema.Number }),
);

const decodeStatusFailure = Schema.decodeUnknownOption(Schema.Struct({ status: Schema.Number }));

export const projectComposioFailure = (error: unknown) => {
  const status = decodeStatusCodeFailure(error).pipe(
    Option.map((failure) => failure.statusCode),
    Option.orElse(() => Option.map(decodeStatusFailure(error), (failure) => failure.status)),
    Option.getOrUndefined,
  );
  const name = error instanceof Error ? error.name : typeof error;

  return Object.assign(new Error(status === undefined ? name : `${name} (status ${status})`), {
    statusCode: status,
  });
};

interface WrapComposioAsyncOptions<T> {
  operation: string;
  message: string;
  cause: ComposioCauseType;
  run: (signal: AbortSignal) => Promise<T>;
}

export const wrapComposioAsync = <T>({
  operation,
  message,
  cause,
  run,
}: WrapComposioAsyncOptions<T>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new ComposioError({
        cause: new cause({
          message,
          operation,
          originalError: Option.some(projectComposioFailure(error)),
        }),
      }),
  }).pipe(Effect.withSpan(`composio.${operation}`));
