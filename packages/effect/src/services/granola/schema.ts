import { Schema } from "effect";

export const GranolaUserSchema = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  email: Schema.String,
});

export const GranolaFolderSchema = Schema.Struct({
  id: Schema.String,
  object: Schema.optional(Schema.String),
  name: Schema.String,
  parent_folder_id: Schema.NullOr(Schema.String),
});

const GranolaCalendarInviteeSchema = Schema.Struct({ email: Schema.String });

export const GranolaCalendarEventSchema = Schema.Struct({
  event_title: Schema.NullOr(Schema.String),
  invitees: Schema.optionalWith(Schema.Array(GranolaCalendarInviteeSchema), { nullable: true }),
  organiser: Schema.NullOr(Schema.String),
  calendar_event_id: Schema.NullOr(Schema.String),
  scheduled_start_time: Schema.NullOr(Schema.String),
  scheduled_end_time: Schema.NullOr(Schema.String),
});

const GranolaSpeakerSchema = Schema.Struct({
  source: Schema.String,
  attribution: Schema.optionalWith(Schema.String, { nullable: true }),
  diarization_label: Schema.optionalWith(Schema.String, { nullable: true }),
  name: Schema.optionalWith(Schema.String, { nullable: true }),
});

export const GranolaTranscriptItemSchema = Schema.Struct({
  speaker: GranolaSpeakerSchema,
  text: Schema.String,
  start_time: Schema.String,
  end_time: Schema.String,
});

export type GranolaTranscriptItem = typeof GranolaTranscriptItemSchema.Type;

export const GranolaNoteSummarySchema = Schema.Struct({
  id: Schema.String,
  object: Schema.optional(Schema.String),
  title: Schema.NullOr(Schema.String),
  owner: GranolaUserSchema,
  created_at: Schema.String,
  updated_at: Schema.String,
});

export type GranolaNoteSummary = typeof GranolaNoteSummarySchema.Type;

export const GranolaNoteSchema = Schema.Struct({
  ...GranolaNoteSummarySchema.fields,
  web_url: Schema.optionalWith(Schema.String, { nullable: true }),
  calendar_event: Schema.NullOr(GranolaCalendarEventSchema),
  attendees: Schema.Array(GranolaUserSchema),
  folder_membership: Schema.Array(GranolaFolderSchema),
  summary_text: Schema.String,
  summary_markdown: Schema.NullOr(Schema.String),
  private_notes_text: Schema.optionalWith(Schema.String, { nullable: true }),
  private_notes_markdown: Schema.optionalWith(Schema.String, { nullable: true }),
  transcript: Schema.optionalWith(Schema.Array(GranolaTranscriptItemSchema), { nullable: true }),
});

export type GranolaNote = typeof GranolaNoteSchema.Type;

export const GranolaNotesPageSchema = Schema.Struct({
  notes: Schema.Array(GranolaNoteSummarySchema),
  hasMore: Schema.Boolean,
  cursor: Schema.NullOr(Schema.String),
});

export const GranolaTranscriptPageSchema = Schema.Struct({
  transcript: Schema.Array(GranolaTranscriptItemSchema),
  hasMore: Schema.Boolean,
  cursor: Schema.NullOr(Schema.String),
});

export const GranolaFoldersPageSchema = Schema.Struct({
  folders: Schema.Array(GranolaFolderSchema),
  hasMore: Schema.Boolean,
  cursor: Schema.NullOr(Schema.String),
});

export type GranolaWebhookScope = "personal" | "public" | "workspace";

export const GranolaWebhookEndpointSchema = Schema.Struct({
  id: Schema.String,
  object: Schema.optional(Schema.String),
  url: Schema.String,
  url_redacted: Schema.optional(Schema.Boolean),
  events: Schema.Array(Schema.String),
  folder_ids: Schema.optional(Schema.Array(Schema.String)),
  scopes: Schema.Array(Schema.String),
  enabled: Schema.optional(Schema.Boolean),
  created_at: Schema.optional(Schema.String),
});

export const GranolaWebhookEndpointCreatedSchema = Schema.Struct({
  ...GranolaWebhookEndpointSchema.fields,
  signing_secret: Schema.Redacted(Schema.String),
});
