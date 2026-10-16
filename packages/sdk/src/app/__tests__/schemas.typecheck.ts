import type { CheckSchema, InputOf, OutputOf } from "@reintersect/sdk/app";
import type { Equal, Expect } from "./expect";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { type } from "arktype";
import { Schema } from "effect";
import * as v from "valibot";
import { z } from "zod";

declare function schemaInfo<S>(schema: CheckSchema<S>): {
  readonly input: InputOf<S>;
  readonly output: OutputOf<S>;
};

const zodInfo = schemaInfo(
  z.object({ title: z.string(), count: z.coerce.number(), at: z.iso.datetime().optional() }),
);
const arkInfo = schemaInfo(
  type({ title: "string", "count?": "number", status: "'open' | 'shipped'" }),
);
const valibotInfo = schemaInfo(
  toStandardJsonSchema(v.object({ title: v.string(), done: v.boolean() })),
);

export type ZodInput = Expect<
  Equal<typeof zodInfo.input, { title: string; count: unknown; at?: string | undefined }>
>;
export type ZodOutput = Expect<
  Equal<typeof zodInfo.output, { title: string; count: number; at?: string | undefined }>
>;
export type ArkOutput = Expect<
  Equal<typeof arkInfo.output, { title: string; status: "open" | "shipped"; count?: number }>
>;
export type ValibotOutput = Expect<
  Equal<typeof valibotInfo.output, { title: string; done: boolean }>
>;

// @ts-expect-error valibot without the JSON Schema adapter only implements StandardSchemaV1
schemaInfo(v.object({ title: v.string() }));

// @ts-expect-error Effect Schema is not a Standard Schema until wrapped, and never has JSON Schema
schemaInfo(Schema.Struct({ title: Schema.String }));

// @ts-expect-error Effect's standardSchemaV1 wrapper still lacks StandardJSONSchemaV1
schemaInfo(Schema.standardSchemaV1(Schema.Struct({ title: Schema.String })));

const handRolled = {
  "~standard": {
    version: 1,
    vendor: "custom",
    validate: (value: unknown) => ({ value: value as { id: string } }),
  },
} as const;

// @ts-expect-error a hand-rolled StandardSchemaV1 without jsonSchema is rejected
schemaInfo(handRolled);

// @ts-expect-error plain objects are not schemas
schemaInfo({ title: "string" });
