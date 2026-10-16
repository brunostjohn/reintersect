import type {
  ReintersectAppHandlerFailedError,
  ReintersectAppSchemaRejectedError,
} from "#app/errors";
import type { ReintersectSchema } from "#app/schemaTypes";
import { Effect, Either } from "effect";
import { validateWith } from "#app/handlers";
import { describeCause } from "./jsonSchema";

export type SchemaTarget = ReintersectAppSchemaRejectedError["target"];

export interface CheckValueOptions {
  readonly schema: ReintersectSchema;
  readonly value: unknown;
  readonly target: SchemaTarget;
}

const issuesOf = (
  error: ReintersectAppSchemaRejectedError | ReintersectAppHandlerFailedError,
): ReadonlyArray<string> =>
  error._tag === "ReintersectAppSchemaRejectedError" ? error.issues : [describeCause(error.cause)];

export const checkValue = ({ schema, target, value }: CheckValueOptions) =>
  validateWith(schema, value, target).pipe(Effect.either, Effect.map(Either.mapLeft(issuesOf)));
