import {
  StoryGateSchema,
  StoryLiveKindSchema,
  StoryRegionKindSchema,
} from "@reintersect/effect/schema/stories";
import { Option, Schema } from "effect";
import { TextAnchorSchema } from "#isomorphic/anchor/schema.ts";
import { textAnchorKey } from "#isomorphic/anchor/textAnchor.ts";
import { ChartAttrsSchema } from "#isomorphic/blockUi/attrs/chart.ts";
import { ProvenanceSourceSchema } from "#isomorphic/provenance/attrs.ts";

export const STORY_FRAGMENT = "story";

export const STORY_NODE = {
  title: "storyTitle",
  region: "storyRegion",
  privateSection: "privateSection",
  hiddenBlock: "hiddenBlock",
  hiddenInline: "hiddenInline",
  agentPrompt: "agentPrompt",
  live: "storyLive",
  messageRun: "messageRun",
  chart: "storyChart",
} as const;

export type StoryNodeType = (typeof STORY_NODE)[keyof typeof STORY_NODE];

export const STORY_NODE_TYPES: ReadonlyArray<StoryNodeType> = Object.values(STORY_NODE);

export const STORY_TEXTLESS_NODE_TYPES: ReadonlyArray<StoryNodeType> = [
  STORY_NODE.region,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
  STORY_NODE.agentPrompt,
  STORY_NODE.live,
  STORY_NODE.messageRun,
  STORY_NODE.chart,
];

export const STORY_GATE_MARK = "gate";

export const STORY_TOP_GROUP = "storyTop";

export const STORY_BLOCK_ID_ATTR = "blockId";

export const STORY_ANCHOR_ID_ATTR = "id";

export const STORY_ID_NODE_TYPES: ReadonlyArray<string> = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "table",
  "tableRow",
  "tableCell",
  "tableHeader",
  "quote",
  "referenceBlock",
  "file",
  "image",
  "video",
  STORY_NODE.region,
  STORY_NODE.privateSection,
  STORY_NODE.agentPrompt,
  STORY_NODE.live,
  STORY_NODE.messageRun,
  STORY_NODE.chart,
];

export const STORY_REQUIRED_EDITOR_GUARDS: ReadonlyArray<string> = [
  "hiddenAnchors@1",
  "storyGateBoundaryGuard@1",
];

export const STORY_MESSAGE_RUN_MAX_MESSAGES = 5;

export const STORY_CHART_MAX_SOURCES = 8;

export const STORY_HISTORY_AT_ATTR = "at";

export const STORY_HISTORY_UNTIL_ATTR = "until";

export const STORY_HISTORY_DATE_NODE_TYPES: ReadonlyArray<string> = ["paragraph"];

const StoryBlockIdSchema = Schema.NullOr(Schema.String);

export const StoryHistoryDateSchema = Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/));

export const StoryHistoryDatesAttrsSchema = Schema.Struct({
  [STORY_HISTORY_AT_ATTR]: StoryHistoryDateSchema,
  [STORY_HISTORY_UNTIL_ATTR]: Schema.NullOr(StoryHistoryDateSchema),
});

export const StoryTitleAttrsSchema = Schema.Struct({ emoji: Schema.NullOr(Schema.String) });

export const StoryRegionAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  kind: StoryRegionKindSchema,
});

export const PrivateSectionAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  gate: StoryGateSchema,
});

export const GateMarkAttrsSchema = Schema.Struct({ gate: StoryGateSchema });

export const HiddenAnchorAttrsSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{22}$/)),
});

export const StoryAgentPromptAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  runId: Schema.NullOr(Schema.String),
  askedByMemberId: Schema.NullOr(Schema.String),
  state: Schema.Literal("draft", "asked"),
});

export const StoryLiveAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  kind: StoryLiveKindSchema,
});

export const MessageRunSourceSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("circle"), teamId: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("dm"),
    memberIds: Schema.Tuple(Schema.String, Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("agentChat"), conversationId: Schema.String }),
);

export const MessageRunAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  source: MessageRunSourceSchema,
  messageIds: Schema.Array(Schema.String).pipe(
    Schema.minItems(1),
    Schema.maxItems(STORY_MESSAGE_RUN_MAX_MESSAGES),
  ),
});

export const StoryChartAttrsSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  chart: ChartAttrsSchema,
  sources: Schema.Array(ProvenanceSourceSchema).pipe(Schema.maxItems(STORY_CHART_MAX_SOURCES)),
});

export const StoryPassageAnchorSchema = Schema.Struct({
  blockId: Schema.String,
  ...TextAnchorSchema.fields,
});

export type StoryJsonValue =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<StoryJsonValue>
  | { readonly [key: string]: StoryJsonValue };

export const StoryJsonValueSchema: Schema.Schema<StoryJsonValue> = Schema.suspend(() =>
  Schema.Union(
    Schema.String,
    Schema.JsonNumber,
    Schema.Boolean,
    Schema.Null,
    Schema.Array(StoryJsonValueSchema),
    Schema.Record({ key: Schema.String, value: StoryJsonValueSchema }),
  ),
).annotations({ identifier: "StoryJsonValue" });

const StoryJsonAttrsSchema = Schema.Record({ key: Schema.String, value: StoryJsonValueSchema });

export interface StoryMarkJson {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: StoryJsonValue };
}

export const StoryMarkJsonSchema: Schema.Schema<StoryMarkJson> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optionalWith(StoryJsonAttrsSchema, { exact: true }),
}).annotations({ identifier: "StoryMarkJson" });

export interface StoryNodeJson {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: StoryJsonValue };
  readonly content?: ReadonlyArray<StoryNodeJson>;
  readonly marks?: ReadonlyArray<StoryMarkJson>;
  readonly text?: string;
}

export const StoryNodeJsonSchema: Schema.Schema<StoryNodeJson> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optionalWith(StoryJsonAttrsSchema, { exact: true }),
  content: Schema.optionalWith(Schema.Array(Schema.suspend(() => StoryNodeJsonSchema)), {
    exact: true,
  }),
  marks: Schema.optionalWith(Schema.Array(StoryMarkJsonSchema), { exact: true }),
  text: Schema.optionalWith(Schema.String, { exact: true }),
}).annotations({ identifier: "StoryNodeJson" });

export type StoryTitleAttrs = typeof StoryTitleAttrsSchema.Type;
export type StoryRegionAttrs = typeof StoryRegionAttrsSchema.Type;
export type PrivateSectionAttrs = typeof PrivateSectionAttrsSchema.Type;
export type GateMarkAttrs = typeof GateMarkAttrsSchema.Type;
export type HiddenAnchorAttrs = typeof HiddenAnchorAttrsSchema.Type;
export type StoryAgentPromptAttrs = typeof StoryAgentPromptAttrsSchema.Type;
export type StoryLiveAttrs = typeof StoryLiveAttrsSchema.Type;
export type MessageRunSource = typeof MessageRunSourceSchema.Type;
export type MessageRunAttrs = typeof MessageRunAttrsSchema.Type;
export type StoryChartAttrs = typeof StoryChartAttrsSchema.Type;
export type StoryHistoryDatesAttrs = typeof StoryHistoryDatesAttrsSchema.Type;
export type StoryPassageAnchor = typeof StoryPassageAnchorSchema.Type;

export const STORY_REACTION_WHOLE_STORY_KEY = "story";

export const storyReactionAnchorKey = (anchor: StoryPassageAnchor | undefined) =>
  Option.match(Option.fromNullable(anchor), {
    onNone: () => STORY_REACTION_WHOLE_STORY_KEY,
    onSome: (passage) => `${passage.blockId}:${textAnchorKey(passage)}`,
  });
