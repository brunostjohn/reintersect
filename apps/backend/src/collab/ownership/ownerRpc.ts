import { StoryGateSchema } from "@reintersect/effect/schema";
import {
  StoryReadRequestSchema,
  StoryReadResultSchema,
  StoryWriteRequestSchema,
  StoryWriteResultSchema,
} from "@reintersect/story-doc";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Schema } from "effect";
import { defineReplicaRpc } from "#collab/ownership/rpcContract";
import {
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryNotOwnerError,
  StoryOwnerUnavailableError,
  StoryViewStaleError,
} from "#collab/types";

export const StoryViewSignatureSchema = Schema.Struct({
  gates: Schema.Array(StoryGateSchema),
  sigHash: Schema.NonEmptyString,
});

export const EnsureViewCommandSchema = Schema.TaggedStruct("EnsureView", {
  signature: StoryViewSignatureSchema,
});

export const LoadViewCommandSchema = Schema.TaggedStruct("LoadView", {
  room: Schema.NonEmptyString,
});

export const SubmitWriteCommandSchema = Schema.TaggedStruct("SubmitWrite", {
  request: StoryWriteRequestSchema,
});

export const ReadStoryCommandSchema = Schema.TaggedStruct("ReadStory", {
  request: StoryReadRequestSchema,
});

export const RetireStoryCommandSchema = Schema.TaggedStruct("RetireStory", {
  intoStoryId: Schema.NonEmptyString,
});

export const StoryOwnerCommandSchema = Schema.Union(
  EnsureViewCommandSchema,
  LoadViewCommandSchema,
  SubmitWriteCommandSchema,
  ReadStoryCommandSchema,
  RetireStoryCommandSchema,
);

export const AbsorbSourceSchema = Schema.Struct({
  storyId: Schema.NonEmptyString,
  doc: StoryNodeJsonSchema,
});

export const PreparedWriteSchema = Schema.Struct({
  coveredGates: Schema.Array(StoryGateSchema),
  sources: Schema.Array(AbsorbSourceSchema),
});

export type EnsureViewCommand = typeof EnsureViewCommandSchema.Type;

export type LoadViewCommand = typeof LoadViewCommandSchema.Type;

export type SubmitWriteCommand = typeof SubmitWriteCommandSchema.Type;

export type ReadStoryCommand = typeof ReadStoryCommandSchema.Type;

export type RetireStoryCommand = typeof RetireStoryCommandSchema.Type;

export type StoryOwnerCommand = typeof StoryOwnerCommandSchema.Type;

export type AbsorbSource = typeof AbsorbSourceSchema.Type;

export type PreparedWrite = typeof PreparedWriteSchema.Type;

export const StoryOwnerFailureSchema = Schema.Union(
  StoryNotFoundError,
  StoryViewStaleError,
  StoryLeakRefusedError,
  StoryNotOwnerError,
  StoryOwnerUnavailableError,
);

export const StoryViewRoomSchema = Schema.Struct({ room: Schema.String, epoch: Schema.Int });

export const StoryViewStateSchema = Schema.Struct({ state: Schema.Uint8ArrayFromBase64 });

export const EnsureViewRpc = defineReplicaRpc({
  kind: "story.ensureView",
  request: Schema.Struct({ storyId: Schema.NonEmptyString, command: EnsureViewCommandSchema }),
  success: StoryViewRoomSchema,
  failure: StoryOwnerFailureSchema,
});

export const LoadViewRpc = defineReplicaRpc({
  kind: "story.loadView",
  request: Schema.Struct({ storyId: Schema.NonEmptyString, command: LoadViewCommandSchema }),
  success: StoryViewStateSchema,
  failure: StoryOwnerFailureSchema,
});

export const SubmitWriteRpc = defineReplicaRpc({
  kind: "story.submitWrite",
  request: Schema.Struct({
    storyId: Schema.NonEmptyString,
    command: SubmitWriteCommandSchema,
    prepared: PreparedWriteSchema,
  }),
  success: StoryWriteResultSchema,
  failure: StoryOwnerFailureSchema,
});

export const ReadStoryRpc = defineReplicaRpc({
  kind: "story.readStory",
  request: Schema.Struct({ storyId: Schema.NonEmptyString, command: ReadStoryCommandSchema }),
  success: StoryReadResultSchema,
  failure: StoryOwnerFailureSchema,
});

export const RetireStoryRpc = defineReplicaRpc({
  kind: "story.retire",
  request: Schema.Struct({ storyId: Schema.NonEmptyString, command: RetireStoryCommandSchema }),
  success: StoryNodeJsonSchema,
  failure: StoryOwnerFailureSchema,
});
