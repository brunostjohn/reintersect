import { Schema } from "effect";

export class AppBuilderEvalError extends Schema.TaggedError<AppBuilderEvalError>()(
  "AppBuilderEvalError",
  { message: Schema.String },
) {}

export const APP_BUILDER_EVAL_CATEGORIES = [
  "poll-block",
  "reference-search",
  "env-secret",
  "unsupported",
  "follow-up",
] as const;

const AppBuilderEvalCategory = Schema.Literal(...APP_BUILDER_EVAL_CATEGORIES);

export const APP_BUILDER_COMMAND_TOOLS = ["bash"] as const;

export const APP_BUILDER_READ_TOOLS = ["read"] as const;

export const APP_BUILDER_WRITE_TOOLS = ["write", "edit", "apply_patch"] as const;

export const AppBuilderEvalStep = Schema.Union(
  Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("command"),
    pattern: Schema.String,
  }),
  Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("tool"),
    tool: Schema.String,
    arguments: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
  }),
  Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("read"),
    pattern: Schema.String,
  }),
  Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("write"),
    pattern: Schema.String,
    contains: Schema.optional(Schema.Array(Schema.String)),
  }),
);

export type AppBuilderEvalStep = typeof AppBuilderEvalStep.Type;

const ReplyCheck = Schema.Struct({
  id: Schema.String,
  anyOf: Schema.NonEmptyArray(Schema.String),
});

export const AppBuilderEvalCase = Schema.Struct({
  id: Schema.String,
  category: AppBuilderEvalCategory,
  request: Schema.String,
  member: Schema.Struct({ role: Schema.Literal("member", "admin") }),
  existingProject: Schema.optional(
    Schema.Struct({ directory: Schema.String, slug: Schema.String, appId: Schema.String }),
  ),
  simulated: Schema.Struct({
    deploy: Schema.optional(Schema.Struct({ appId: Schema.String, versionId: Schema.String })),
    previewSecretMissing: Schema.optional(Schema.Boolean),
  }),
  steps: Schema.Array(AppBuilderEvalStep),
  required: Schema.Array(Schema.String),
  forbidden: Schema.Array(Schema.String),
  ordered: Schema.Array(Schema.Tuple(Schema.String, Schema.String)),
  replyIncludes: Schema.Array(ReplyCheck),
  replyExcludes: Schema.Array(ReplyCheck),
  judged: Schema.Array(Schema.String),
});

export type AppBuilderEvalCase = typeof AppBuilderEvalCase.Type;

export interface AppBuilderEvalCall {
  readonly tool: string;
  readonly command?: string;
  readonly path?: string;
  readonly content?: string;
  readonly arguments?: Readonly<Record<string, unknown>>;
}

export interface AppBuilderEvalTrace {
  readonly calls: ReadonlyArray<AppBuilderEvalCall>;
  readonly reply: string;
  readonly terminated: boolean;
}

export interface AppBuilderEvalFixture {
  readonly name: string;
  readonly evalCase: AppBuilderEvalCase;
}
