import type { ParseResult } from "effect";
import type { AnyBlockDef } from "#app/blockBase";
import { Either, Option, Predicate, Schema, SchemaAST } from "effect";
import { ReintersectAppSchemaRejectedError } from "#app/errors";

export type StateSchema = Schema.Schema<unknown, unknown, never>;

export const EFFECT_STATE_KEY = "~effectState";

const isStateSchema = (value: unknown): value is StateSchema => Schema.isSchema(value);

const rejected = (message: string) => (error: ParseResult.ParseError) =>
  new ReintersectAppSchemaRejectedError({ message, target: "state", issues: [error.message] });

export const stateSchemaOf = (block: AnyBlockDef | undefined) =>
  Option.liftPredicate(
    Predicate.hasProperty(block, EFFECT_STATE_KEY) ? block[EFFECT_STATE_KEY] : undefined,
    isStateSchema,
  );

export const encode = (schema: StateSchema, value: unknown) =>
  Either.mapLeft(
    Schema.encodeUnknownEither(schema)(value),
    rejected("The state does not match its schema."),
  );

export const decode = (schema: StateSchema, value: unknown) =>
  Either.mapLeft(
    Schema.decodeUnknownEither(schema)(value),
    rejected("The stored state does not match its schema."),
  );

export const encodePartial = (schema: StateSchema, value: unknown) =>
  Either.try({
    try: () => Schema.make<unknown, unknown, never>(SchemaAST.partial(schema.ast)),
    catch: () =>
      new ReintersectAppSchemaRejectedError({
        message: "This state schema cannot encode partial state.",
        target: "state",
        issues: [],
      }),
  }).pipe(Either.flatMap((partial) => encode(partial, value)));
