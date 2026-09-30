import { Schema } from "effect";
import { CallRsvpResponse } from "#errors/callRsvp";

export const PublicRsvpCallStatus = Schema.Literal("scheduled", "live", "ended", "cancelled");

export const PublicRsvpResponseSchema = Schema.Struct({
  call: Schema.Struct({
    title: Schema.NullOr(Schema.String),
    workspaceName: Schema.String,
    workspaceLogo: Schema.NullOr(Schema.String),
    workspaceLogoTransformedAt: Schema.NullOr(Schema.Number),
    scheduledFor: Schema.NullOr(Schema.Number),
    endsAt: Schema.NullOr(Schema.Number),
    status: PublicRsvpCallStatus,
    shareToken: Schema.String,
  }),
  inviter: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    image: Schema.NullOr(Schema.String),
    imageTransformedAt: Schema.NullOr(Schema.Number),
  }),
  invite: Schema.Struct({
    email: Schema.String,
    rsvp: Schema.NullOr(CallRsvpResponse),
    closed: Schema.Boolean,
  }),
});

export type PublicRsvpResponse = typeof PublicRsvpResponseSchema.Type;
