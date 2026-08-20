import { Effect, Option, Predicate } from "effect";
import { type ComposioCauseType, ComposioError } from "#errors/index";

const numericProperty = (record: Record<string | symbol, unknown>, key: string) => {
  const value = record[key];

  return typeof value === "number" ? value : undefined;
};

export const projectComposioFailure = (error: unknown) => {
  const status = Predicate.isRecord(error)
    ? (numericProperty(error, "statusCode") ?? numericProperty(error, "status"))
    : undefined;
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
