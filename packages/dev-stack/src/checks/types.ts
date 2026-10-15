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

export const CheckWorkspace = Schema.Struct({
  ...Workspace.fields,
  directory: Schema.String,
  scripts: Schema.Record({ key: Schema.String, value: Schema.String }),
});

export interface CheckWorkspace extends Schema.Schema.Type<typeof CheckWorkspace> {}

export const CheckSelection = Schema.Struct({
  base: Schema.String,
  changed: Schema.Array(Schema.String),
  related: Schema.Array(Schema.String),
  full: Schema.Array(Schema.String),
  projects: Schema.Array(CheckWorkspace),
  reasons: Schema.Array(Schema.String),
});

export interface CheckSelection extends Schema.Schema.Type<typeof CheckSelection> {}

export const MAX_UNIT_SHARDS = 12;

export const CheckPlan = Schema.Struct({
  jobs: Schema.Struct({
    build: Schema.Boolean,
    preview: Schema.Boolean,
    rsvp: Schema.Boolean,
    dashboard: Schema.Boolean,
    shared: Schema.Boolean,
    perf: Schema.Boolean,
  }),
  selection: Schema.NullOr(CheckSelection),
  buildSelection: Schema.NullOr(CheckSelection),
  shardCount: Schema.Number.pipe(Schema.int(), Schema.between(1, MAX_UNIT_SHARDS)),
});

export interface CheckPlan extends Schema.Schema.Type<typeof CheckPlan> {}

export interface SelectChecksOptions {
  readonly cwd: string;
  readonly base: string;
  readonly full: boolean;
  readonly tests: boolean;
}
