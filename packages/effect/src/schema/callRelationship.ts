import { Schema } from "effect";

export const CALL_RELATIONSHIP_EMAILS_MAX = 50;

const CALL_RELATIONSHIP_EMAIL_MAX_LENGTH = 254;

const CallRelationshipDaySchema = Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/));

export const CallRelationshipPromiseSchema = Schema.Struct({
  memoryId: Schema.String,
  text: Schema.String,
  due: Schema.NullOr(CallRelationshipDaySchema),
  overdue: Schema.Boolean,
});

export type CallRelationshipPromise = typeof CallRelationshipPromiseSchema.Type;

export const CallRelationshipCallSchema = Schema.Struct({
  callId: Schema.String,
  title: Schema.NullOr(Schema.String),
  at: Schema.Number,
  permalink: Schema.String,
});

export type CallRelationshipCall = typeof CallRelationshipCallSchema.Type;

export const CallRelationshipMemberSchema = Schema.Struct({
  memberId: Schema.String,
  name: Schema.String,
  callCount: Schema.Int,
});

export type CallRelationshipMember = typeof CallRelationshipMemberSchema.Type;

export const CallRelationshipContactSchema = Schema.Struct({
  email: Schema.String,
  name: Schema.String,
  lastCall: Schema.NullOr(CallRelationshipCallSchema),
  members: Schema.Array(CallRelationshipMemberSchema),
});

export type CallRelationshipContact = typeof CallRelationshipContactSchema.Type;

export const CallRelationshipSchema = Schema.Struct({
  key: Schema.String,
  name: Schema.String,
  callCount: Schema.Int,
  lastCall: Schema.NullOr(CallRelationshipCallSchema),
  theirPromises: Schema.Array(CallRelationshipPromiseSchema),
  ourPromises: Schema.Array(CallRelationshipPromiseSchema),
  contacts: Schema.Array(CallRelationshipContactSchema),
});

export type CallRelationship = typeof CallRelationshipSchema.Type;

export const CallRelationshipGuestSchema = Schema.Struct({
  identity: Schema.String,
  email: Schema.String,
});

export type CallRelationshipGuest = typeof CallRelationshipGuestSchema.Type;

export const CircleRelationshipsSchema = Schema.Struct({
  relationships: Schema.Array(CallRelationshipSchema),
});

export type CircleRelationships = typeof CircleRelationshipsSchema.Type;

export const CallRelationshipsSchema = Schema.Struct({
  relationships: Schema.Array(CallRelationshipSchema),
  guests: Schema.Array(CallRelationshipGuestSchema),
});

export type CallRelationships = typeof CallRelationshipsSchema.Type;

export const CircleRelationshipsQuerySchema = Schema.Struct({
  teamId: Schema.String,
  emails: Schema.Array(
    Schema.String.pipe(Schema.maxLength(CALL_RELATIONSHIP_EMAIL_MAX_LENGTH)),
  ).pipe(Schema.maxItems(CALL_RELATIONSHIP_EMAILS_MAX)),
});

export type CircleRelationshipsQuery = typeof CircleRelationshipsQuerySchema.Type;
