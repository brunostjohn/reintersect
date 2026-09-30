import { Schema } from "effect";

export const Workspace = Schema.Struct({ name: Schema.String, path: Schema.String });

export const Manifest = Schema.Struct({
  scripts: Schema.optionalWith(Schema.Record({ key: Schema.String, value: Schema.String }), {
    default: () => ({}),
  }),
});

const ShardNumber = Schema.NumberFromString.pipe(Schema.int(), Schema.positive());

export const Shard = Schema.transform(
  Schema.TemplateLiteralParser(ShardNumber, "/", ShardNumber),
  Schema.Struct({ index: Schema.Number, count: Schema.Number }),
  {
    strict: true,
    decode: ([index, , count]) => ({ index, count }),
    encode: ({ index, count }) => [index, "/", count] as const,
  },
).pipe(
  Schema.filter(
    ({ index, count }) => index <= count || `Shard ${index} is outside its count of ${count}`,
  ),
);

export interface CheckShard extends Schema.Schema.Type<typeof Shard> {}

export interface CheckWorkspace extends Schema.Schema.Type<typeof Workspace> {
  readonly directory: string;
  readonly scripts: Schema.Schema.Type<typeof Manifest>["scripts"];
}

export interface CheckSelection {
  readonly base: string;
  readonly changed: readonly string[];
  readonly related: readonly string[];
  readonly full: readonly string[];
  readonly projects: readonly CheckWorkspace[];
  readonly reasons: readonly string[];
}

export interface SelectChecksOptions {
  readonly cwd: string;
  readonly base: string;
  readonly full: boolean;
  readonly tests: boolean;
}
