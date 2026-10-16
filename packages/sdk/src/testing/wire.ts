import type { BlockTree, TreeNode } from "./types";
import { Schema } from "effect";

const JsonRecordSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const TreeMarkSchema = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(JsonRecordSchema),
});

const TreeNodeSchema: Schema.Schema<TreeNode> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(JsonRecordSchema),
  content: Schema.optional(Schema.Array(Schema.suspend(() => TreeNodeSchema))),
  text: Schema.optional(Schema.String),
  marks: Schema.optional(Schema.Array(TreeMarkSchema)),
});

export const BlockTreeSchema: Schema.Schema<BlockTree> = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: Schema.Struct({ catalog: Schema.Number, summary: Schema.String }),
  content: Schema.Array(TreeNodeSchema),
});

const ActionTableSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Struct({ name: Schema.String, args: Schema.optional(Schema.Unknown) }),
});

const ToneSchema = Schema.Literal("neutral", "info", "success", "warning", "danger");

const NoticeSchema = Schema.Struct({ tone: ToneSchema, text: Schema.String });

const StatusSchema = Schema.Struct({ state: Schema.String, label: Schema.String });

export const RenderedSchema = Schema.Struct({ tree: BlockTreeSchema, actions: ActionTableSchema });

export const InsertedSchema = Schema.Struct({
  state: JsonRecordSchema,
  tree: BlockTreeSchema,
  actions: ActionTableSchema,
});

export const ActedSchema = Schema.Struct({
  state: Schema.optional(JsonRecordSchema),
  tree: Schema.optional(BlockTreeSchema),
  actions: Schema.optional(ActionTableSchema),
  notice: Schema.optional(NoticeSchema),
  fieldErrors: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
  openUrl: Schema.optional(Schema.String),
  final: Schema.optional(Schema.Struct({ summary: Schema.optional(Schema.String) })),
  notify: Schema.optional(
    Schema.Array(Schema.Struct({ memberId: Schema.String, text: Schema.String })),
  ),
  revalidate: Schema.optional(Schema.Boolean),
});

export const OptionsSchema = Schema.Struct({
  options: Schema.Array(
    Schema.Struct({
      value: Schema.String,
      label: Schema.String,
      description: Schema.optional(Schema.String),
    }),
  ),
});

export const ResolvedSchema = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      url: Schema.String,
      access: Schema.Literal("granted", "unauthorized", "forbidden", "notFound", "unavailable"),
      visibility: Schema.optional(Schema.Literal("public", "restricted")),
      externalId: Schema.optional(Schema.String),
      title: Schema.optional(Schema.String),
      summary: Schema.optional(Schema.String),
      subtitle: Schema.optional(Schema.String),
      icon: Schema.optional(Schema.String),
      status: Schema.optional(StatusSchema),
      updatedAt: Schema.optional(Schema.DateFromString),
      block: Schema.optional(RenderedSchema),
    }),
  ),
});

export const SearchHitsSchema = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      url: Schema.String,
      title: Schema.String,
      subtitle: Schema.optional(Schema.String),
      status: Schema.optional(StatusSchema),
    }),
  ),
});

export const InvocationDeferralSchema = Schema.Struct({
  visibility: Schema.Literal("public", "private"),
});

export const InvocationAnswerSchema = Schema.Struct({
  visibility: Schema.Literal("public", "private"),
  content: Schema.optional(JsonRecordSchema),
  block: Schema.optional(Schema.Struct({ type: Schema.String, props: JsonRecordSchema })),
  notice: Schema.optional(NoticeSchema),
});

export const EventOutcomeSchema = Schema.Struct({
  handled: Schema.optional(Schema.Number),
  duplicate: Schema.optional(Schema.Boolean),
  ignored: Schema.optional(Schema.Boolean),
});

export const ErrorBodySchema = Schema.Struct({
  error: Schema.Struct({
    code: Schema.String,
    message: Schema.String,
    issues: Schema.optional(Schema.Array(Schema.String)),
  }),
});
