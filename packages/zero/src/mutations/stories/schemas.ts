import {
  Cuid2Schema,
  StoryGateSchema,
  StoryGuidanceKindSchema,
  StoryPhaseSchema,
} from "@reintersect/effect/schema";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Duration, Schema } from "effect";

export const STORY_UPDATE_REQUEST_COOLDOWN = Duration.minutes(10);

export const STORY_RUN_INSTRUCTION_MAX_LENGTH = 2000;

export const STORY_GUIDANCE_TEXT_MAX_LENGTH = 400;

export const STORY_GUIDANCE_MAX_LINES = 12;

export const STORY_GUIDANCE_MAX_CHARS = 1200;

export const STORY_COMPOSE_PROMPT_MIN_LENGTH = 3;

export const STORY_COMPOSE_PROMPT_MAX_LENGTH = 500;

export const STORY_COMPOSE_LIMIT = 3;

export const STORY_WORKING_TITLE_MAX_LENGTH = 60;

export const STORY_ADDABLE_SOURCE_KINDS = [
  "conversation",
  "call",
  "decision",
  "agentChat",
  "codingSession",
] as const;

export type StoryAddableSourceKind = (typeof STORY_ADDABLE_SOURCE_KINDS)[number];

export const STORY_CREATE_SOURCE_KINDS = [
  "conversation",
  "call",
  "agentChat",
  "codingSession",
] as const satisfies ReadonlyArray<StoryAddableSourceKind>;

const StoryRowGateArgSchema = Schema.NullOr(StoryGateSchema);

const StoryInstructionSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(STORY_RUN_INSTRUCTION_MAX_LENGTH),
);

export const StoryIdArgsSchema = Schema.Struct({ storyId: Schema.String });

export const StoryRequestBriefArgsSchema = Schema.Struct({});

export const StoryAudienceArgSchema = Schema.Union(
  Schema.TaggedStruct("workspace", {}),
  Schema.TaggedStruct("circle", { teamId: Schema.String }),
  Schema.TaggedStruct("pair", { memberId: Schema.String }),
  Schema.TaggedStruct("agentChat", { agentConversationId: Schema.String }),
);

export type StoryAudienceArg = typeof StoryAudienceArgSchema.Type;

export const StoryCreateArgsSchema = Schema.Struct({
  storyId: Cuid2Schema,
  createdAt: Schema.Int,
  audience: StoryAudienceArgSchema,
  from: Schema.NullOr(
    Schema.Struct({
      id: Cuid2Schema,
      kind: Schema.Literal(...STORY_CREATE_SOURCE_KINDS),
      targetId: Schema.String,
    }),
  ),
});

export const StoryFindThreadArgsSchema = Schema.Struct({
  storyId: Cuid2Schema,
  prompt: Schema.Trim.pipe(
    Schema.minLength(STORY_COMPOSE_PROMPT_MIN_LENGTH),
    Schema.maxLength(STORY_COMPOSE_PROMPT_MAX_LENGTH),
  ),
});

export const StoryReactArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  storyId: Schema.String,
  emoji: Schema.NonEmptyString,
  createdAt: Schema.Int,
  anchor: Schema.optional(StoryPassageAnchorSchema),
  gate: StoryRowGateArgSchema,
});

export const StoryUnreactArgsSchema = Schema.Struct({
  storyId: Schema.String,
  emoji: Schema.NonEmptyString,
  anchorKey: Schema.NonEmptyString,
});

export const StorySetPhaseArgsSchema = Schema.Struct({
  storyId: Schema.String,
  phase: StoryPhaseSchema,
  waitingOnMemberId: Schema.optional(Schema.String),
  changeId: Cuid2Schema,
  at: Schema.Int,
});

export const StoryMergeArgsSchema = Schema.Struct({
  storyId: Schema.String,
  intoStoryId: Schema.String,
});

export const StoryAddSourceArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  storyId: Schema.String,
  kind: Schema.Literal(...STORY_ADDABLE_SOURCE_KINDS),
  targetId: Schema.String,
});

export const StorySourceIdArgsSchema = Schema.Struct({ sourceId: Schema.String });

export const StoryAskArgsSchema = Schema.Struct({
  runId: Cuid2Schema,
  storyId: Schema.String,
  blockId: Schema.NonEmptyString,
  prompt: StoryInstructionSchema,
  gate: StoryRowGateArgSchema,
  createdAt: Schema.Int,
});

export const StorySteerArgsSchema = Schema.Struct({
  runId: Cuid2Schema,
  storyId: Schema.String,
  anchor: StoryPassageAnchorSchema,
  instruction: StoryInstructionSchema,
  gate: StoryRowGateArgSchema,
  createdAt: Schema.Int,
});

export const StoryRunIdArgsSchema = Schema.Struct({ runId: Schema.String });

export const StoryRetryRunArgsSchema = Schema.Struct({
  runId: Schema.String,
  newRunId: Cuid2Schema,
});

const StoryGuidanceTextSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(STORY_GUIDANCE_TEXT_MAX_LENGTH),
);

export const StoryGuidanceChangeSchema = Schema.Union(
  Schema.TaggedStruct("edit", { text: StoryGuidanceTextSchema }),
  Schema.TaggedStruct("retire", {}),
);

export const StoryEditGuidanceArgsSchema = Schema.Struct({
  guidanceId: Schema.String,
  change: StoryGuidanceChangeSchema,
});

export const StoryAddGuidanceArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  storyId: Schema.String,
  gate: StoryRowGateArgSchema,
  kind: StoryGuidanceKindSchema,
  text: StoryGuidanceTextSchema,
  createdAt: Schema.Int,
});
