import { CallSummarySchema } from "@reintersect/calls";
import { Schema } from "effect";

export const PublicRecapParticipantKind = Schema.Literal("member", "guest", "agent");

export const PublicRecapCallSchema = Schema.Struct({
  title: Schema.NullOr(Schema.String),
  workspaceName: Schema.String,
  workspaceLogo: Schema.NullOr(Schema.String),
  workspaceLogoTransformedAt: Schema.NullOr(Schema.Number),
  startedAt: Schema.NullOr(Schema.Number),
  endedAt: Schema.NullOr(Schema.Number),
  durationSeconds: Schema.NullOr(Schema.Number),
  degraded: Schema.Boolean,
  degradedGapMinutes: Schema.NullOr(Schema.Int),
});

export const PublicRecapParticipantSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: PublicRecapParticipantKind,
  image: Schema.NullOr(Schema.String),
  imageTransformedAt: Schema.NullOr(Schema.Number),
  joined: Schema.Boolean,
  handle: Schema.NullOr(Schema.String),
});

export const PublicRecapChromeSchema = Schema.Struct({
  call: PublicRecapCallSchema,
  participants: Schema.Array(PublicRecapParticipantSchema),
  summary: CallSummarySchema,
  probableRefs: Schema.optional(Schema.Array(Schema.String)),
});

export type PublicRecapChrome = typeof PublicRecapChromeSchema.Type;

export const PublicRecapResponseSchema = Schema.Struct({
  ...PublicRecapChromeSchema.fields,
  viewerParticipantIds: Schema.Array(Schema.String),
});

export type PublicRecapResponse = typeof PublicRecapResponseSchema.Type;

export const PublicRecapAccessSchema = Schema.Union(
  Schema.TaggedStruct("guest", {
    callId: Schema.String,
    inviteId: Schema.String,
    expiresAt: Schema.Number,
    participantIds: Schema.Array(Schema.String),
  }),
  Schema.TaggedStruct("share", { callId: Schema.String }),
);

export type PublicRecapAccess = typeof PublicRecapAccessSchema.Type;

export const PublicRecapProcessingStatus = Schema.Literal(
  "transcribing",
  "summarizing",
  "ready",
  "failed",
  "skipped",
);

export type PublicRecapProcessingStatus = typeof PublicRecapProcessingStatus.Type;

export const PublicRecapStatusEventSchema = Schema.Struct({
  processingStatus: PublicRecapProcessingStatus,
});

export type PublicRecapStatusEvent = typeof PublicRecapStatusEventSchema.Type;
