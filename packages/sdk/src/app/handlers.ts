import type { ReintersectSchema } from "./schemaTypes";
import type { StandardSchemaV1 } from "./standardSchema";
import { Array, Effect, Either, Option, Predicate, pipe, Stream } from "effect";
import { ReintersectAppHandlerFailedError, ReintersectAppSchemaRejectedError } from "./errors";

type SchemaTarget = ReintersectAppSchemaRejectedError["target"];

const handlerFailed = (handler: string) => (cause: unknown) =>
  new ReintersectAppHandlerFailedError({ message: `${handler} failed.`, handler, cause });

const settle = <A>(handler: string, value: A | PromiseLike<A>) => {
  if (Effect.isEffect(value)) {
    return Effect.mapError(value as Effect.Effect<A, unknown>, handlerFailed(handler));
  }
  return Predicate.isPromiseLike(value)
    ? Effect.tryPromise({ try: async () => await value, catch: handlerFailed(handler) })
    : Effect.succeed(value);
};

export const invokeHandler = <A>(handler: string, run: () => A | PromiseLike<A>) =>
  Effect.try({ try: run, catch: handlerFailed(handler) }).pipe(
    Effect.flatMap((value) => settle(handler, value)),
  );

const isAnswerStream = (value: unknown): value is Stream.Stream<unknown, unknown> =>
  Predicate.hasProperty(value, Stream.StreamTypeId);

const isAsyncIterable = (value: unknown): value is AsyncIterable<unknown> =>
  Predicate.hasProperty(value, Symbol.asyncIterator) &&
  Predicate.isFunction(value[Symbol.asyncIterator]);

const withReturnValue = async function* (iterable: AsyncIterable<unknown>) {
  const last: unknown = yield* iterable;

  if (last !== undefined) yield last;
};

export const answerSourceOf = (result: unknown, handler: string) =>
  Option.firstSomeOf([
    Option.map(Option.liftPredicate(result, isAnswerStream), (stream) =>
      Stream.mapError(stream, handlerFailed(handler)),
    ),
    Option.map(Option.liftPredicate(result, isAsyncIterable), (iterable) =>
      Stream.fromAsyncIterable(withReturnValue(iterable), handlerFailed(handler)),
    ),
  ]);

const issuePath = (issue: StandardSchemaV1.Issue) =>
  pipe(
    issue.path ?? [],
    Array.map((segment) =>
      String(Predicate.isRecord(segment) && "key" in segment ? segment.key : segment),
    ),
    Array.join("."),
  );

const issueText = (issue: StandardSchemaV1.Issue) => {
  const path = issuePath(issue);

  return path.length === 0 ? issue.message : `${path}: ${issue.message}`;
};

export const validateWith = (schema: ReintersectSchema, value: unknown, target: SchemaTarget) =>
  invokeHandler(`The ${target} schema`, () => schema["~standard"].validate(value)).pipe(
    Effect.flatMap((result) =>
      result.issues === undefined
        ? Effect.succeed(result.value)
        : Effect.fail(
            new ReintersectAppSchemaRejectedError({
              message: `The ${target} did not match its schema.`,
              target,
              issues: Array.map(result.issues, issueText),
            }),
          ),
    ),
  );

export const acceptsUndefinedSync = (schema: ReintersectSchema) =>
  Either.match(
    Either.try(() => schema["~standard"].validate(undefined)),
    {
      onLeft: () => false,
      onRight: (result) => !Predicate.isPromiseLike(result) && result.issues === undefined,
    },
  );
