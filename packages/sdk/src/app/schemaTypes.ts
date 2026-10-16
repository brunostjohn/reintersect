import type { StandardJSONSchemaV1, StandardSchemaV1, StandardTypedV1 } from "./standardSchema";

export interface ReintersectSchema<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaV1.Props<Input, Output> &
    StandardJSONSchemaV1.Props<Input, Output>;
}

export interface SchemaError<Message extends string> {
  readonly "~reintersect.schemaError": Message;
}

interface WithJsonSchema {
  readonly "~standard": { readonly jsonSchema: StandardJSONSchemaV1.Converter };
}

interface ValibotVendor {
  readonly "~standard": { readonly vendor: "valibot" };
}

interface EffectSchemaLike {
  readonly ast: unknown;
  readonly Type: unknown;
  readonly Encoded: unknown;
}

export type CheckSchema<S> = S extends StandardSchemaV1 & WithJsonSchema
  ? S
  : S extends EffectSchemaLike
    ? SchemaError<"Effect Schema values belong to the Effect entry: import from @reintersect/sdk/effect/app">
    : S extends ValibotVendor
      ? SchemaError<"Valibot schemas need JSON Schema support: wrap it with toStandardJsonSchema() from @valibot/to-json-schema">
      : S extends StandardSchemaV1
        ? SchemaError<"This schema cannot produce JSON Schema (StandardJSONSchemaV1). Use zod >= 4.2, arktype >= 2.1.28, or valibot with toStandardJsonSchema()">
        : SchemaError<"Expected a Standard Schema (zod, arktype, or valibot)">;

export type InputOf<S> = S extends StandardTypedV1 ? StandardTypedV1.InferInput<S> : undefined;

export type OutputOf<S> = S extends StandardTypedV1 ? StandardTypedV1.InferOutput<S> : undefined;

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

export type CheckStateSchema<S> =
  CheckSchema<S> extends S
    ? Equals<InputOf<S>, OutputOf<S>> extends true
      ? S
      : SchemaError<"Block state is stored as JSON and Standard Schema has no encode step: the state schema must not transform values (its input and output types differ)">
    : CheckSchema<S>;
