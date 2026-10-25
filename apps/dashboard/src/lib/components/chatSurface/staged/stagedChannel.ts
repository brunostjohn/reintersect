import type { StagedEvent, StagedEventsShape } from "./types";
import { Effect, Option, Schema } from "effect";
import { StagedEntrySchema } from "./stagedSchema";

export const STAGED_CHANNEL_NAME = "reintersect-staged-messages";

export const STAGED_SYNC_TAG = "reintersect-staged-messages";

export const STAGED_RUN_MESSAGE = "stagedRun";

export const STAGED_ACCEPTED_MESSAGE = "stagedAccepted";

export const STAGED_ADOPT_MESSAGE = "stagedAdopt";

export const STAGED_HAND_OFF_MESSAGE = "stagedHandOff";

export const StagedRunRequestSchema = Schema.Struct({
  type: Schema.Literal(STAGED_RUN_MESSAGE),
  messageId: Schema.String,
});

export const StagedAdoptRequestSchema = Schema.Struct({
  type: Schema.Literal(STAGED_ADOPT_MESSAGE),
  messageIds: Schema.NonEmptyArray(Schema.String),
});

export const StagedHandOffRequestSchema = Schema.Struct({
  type: Schema.Literal(STAGED_HAND_OFF_MESSAGE),
  entries: Schema.NonEmptyArray(StagedEntrySchema),
});

export const StagedAcceptedSchema = Schema.Struct({
  type: Schema.Literal(STAGED_ACCEPTED_MESSAGE),
});

const StagedStatusEventSchema = Schema.Struct({
  kind: Schema.Literal("publishing", "published", "failed", "deferred", "updated", "gone"),
  messageId: Schema.String,
});

const StagedProgressEventSchema = Schema.Struct({
  kind: Schema.Literal("progress"),
  messageId: Schema.String,
  localId: Schema.String,
  progress: Schema.Number,
});

export const StagedEventSchema = Schema.Union(StagedStatusEventSchema, StagedProgressEventSchema);

export const openStagedChannel = () =>
  Option.map(
    Option.fromNullable(globalThis.BroadcastChannel),
    (Channel) => new Channel(STAGED_CHANNEL_NAME),
  );

export const broadcastStagedEvents = (
  channel: Option.Option<BroadcastChannel>,
  onEvent: (event: StagedEvent) => void = () => undefined,
): StagedEventsShape => ({
  publish: (event) =>
    Effect.sync(() => {
      onEvent(event);
      if (Option.isSome(channel)) channel.value.postMessage(event);
    }),
});
