import { Rpc, RpcGroup } from "@effect/rpc";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { TextAnchorSchema } from "@reintersect/tiptap/isomorphic";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Schema } from "effect";
import {
  StoryClientOutdatedError,
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
} from "#collab/types";
import { DbError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";

export { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
export {
  StoryClientOutdatedError,
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
} from "#collab/types";

export const STORY_GATE_COMMAND_MAX_BLOCKS = 500;

export const STORY_GATE_COMMAND_MAX_RANGES = 100;

export const STORY_EDITOR_GUARDS_MAX = 16;

const STORY_EDITOR_GUARD_MAX_LENGTH = 64;

const StoryIdSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/));

const StoryBlockIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const StoryGateWriteIdSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/));

export const StoryGateRangeSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  anchor: TextAnchorSchema,
});

const StoryGateTargetFields = {
  writeId: StoryGateWriteIdSchema,
  blockIds: Schema.Array(StoryBlockIdSchema).pipe(Schema.maxItems(STORY_GATE_COMMAND_MAX_BLOCKS)),
  ranges: Schema.optionalWith(
    Schema.Array(StoryGateRangeSchema).pipe(Schema.maxItems(STORY_GATE_COMMAND_MAX_RANGES)),
    { default: () => [] },
  ),
  gate: StoryGateSchema,
};

export const StoryGateNarrowSchema = Schema.TaggedStruct("narrow", StoryGateTargetFields);

export const StoryGateWidenSchema = Schema.TaggedStruct("widen", {
  ...StoryGateTargetFields,
  confirmed: Schema.Boolean,
});

export const StoryGateCommandSchema = Schema.Union(StoryGateNarrowSchema, StoryGateWidenSchema);

export type StoryGateCommand = typeof StoryGateCommandSchema.Type;

export const StoryGateRefusedReasonSchema = Schema.Literal(
  "gateNotPassed",
  "unconfirmed",
  "targetHidden",
  "rangeAmbiguous",
  "gateViolation",
);

export type StoryGateRefusedReason = typeof StoryGateRefusedReasonSchema.Type;

export class StoryGateRefusedError extends Schema.TaggedError<StoryGateRefusedError>()(
  "StoryGateRefusedError",
  { storyId: Schema.String, reason: StoryGateRefusedReasonSchema },
) {}

export const StoryClientEditorFields = {
  schemaFingerprint: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  editorGuards: Schema.Array(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(STORY_EDITOR_GUARD_MAX_LENGTH)),
  ).pipe(Schema.maxItems(STORY_EDITOR_GUARDS_MAX)),
};

export const StoryClientEditorSchema = Schema.Struct(StoryClientEditorFields);

export type StoryClientEditor = typeof StoryClientEditorSchema.Type;

export const StoryCollabTicketSchema = Schema.Struct({
  room: Schema.String,
  token: Schema.String,
  expiresAt: Schema.Int,
});

export type StoryCollabTicket = typeof StoryCollabTicketSchema.Type;

export const StoryViewSnapshotSchema = Schema.Struct({
  doc: StoryNodeJsonSchema,
  room: Schema.NullOr(Schema.String),
  token: Schema.NullOr(Schema.String),
});

export type StoryViewSnapshot = typeof StoryViewSnapshotSchema.Type;

export class StoriesCollabRPC extends RpcGroup.make(
  Rpc.make("StoryCollabTicket", {
    payload: { storyId: StoryIdSchema, ...StoryClientEditorFields },
    success: StoryCollabTicketSchema,
    error: Schema.Union(
      StoryNotFoundError,
      StoryClientOutdatedError,
      StoryOwnerUnavailableError,
      DbError,
    ),
  }),
  Rpc.make("StoryViewSnapshot", {
    payload: { storyId: StoryIdSchema, ...StoryClientEditorFields },
    success: StoryViewSnapshotSchema,
    error: Schema.Union(
      StoryNotFoundError,
      StoryLeakRefusedError,
      StoryOwnerUnavailableError,
      DbError,
    ),
  }),
  Rpc.make("StoryGateCommand", {
    payload: { storyId: StoryIdSchema, command: StoryGateCommandSchema },
    success: Schema.Struct({ applied: Schema.Boolean }),
    error: Schema.Union(
      StoryNotFoundError,
      StoryGateRefusedError,
      StoryOwnerUnavailableError,
      DbError,
    ),
  }),
).middleware(OrgRpcMiddleware) {}
