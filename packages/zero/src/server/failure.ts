import { Cause, Exit, Option } from "effect";

const effectExit = (error: unknown) => {
  if (!(error instanceof Error && Exit.isExit(error.cause))) return Option.none();

  return Exit.isFailure(error.cause) ? Option.some(error.cause) : Option.none();
};

export const mutationFailure = <Error>(error: unknown) =>
  effectExit(error).pipe(
    Option.flatMap((exit) => Cause.failureOption(exit.cause)),
  ) as Option.Option<Error>;

export const mutationDefect = (error: unknown) =>
  effectExit(error).pipe(
    Option.match({
      onNone: () => error,
      onSome: (exit) => Cause.squash(exit.cause),
    }),
  );
