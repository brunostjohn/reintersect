import { jsonSchema, Output } from "ai";
import { Effect, ParseResult, Schema } from "effect";
import { toJsonSchema7 } from "#ai/vercelSdk/utils";

export class ModelOutputDecodeError extends Schema.TaggedError<ModelOutputDecodeError>()(
  "ModelOutputDecodeError",
  { issues: Schema.String },
) {}

export const effectObjectOutput = <A, I>(schema: Schema.Schema<A, I>) =>
  Output.object({ schema: jsonSchema<unknown>(toJsonSchema7(schema)) });

export const decodeEffectOutput =
  <A, I>(schema: Schema.Schema<A, I>) =>
  (value: unknown) =>
    Schema.decodeUnknown(schema)(value).pipe(
      Effect.mapError(
        (error) =>
          new ModelOutputDecodeError({ issues: ParseResult.TreeFormatter.formatErrorSync(error) }),
      ),
    );
