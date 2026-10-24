import { Duration, Schema } from "effect";

export const CircleAgentNoteKindSchema = Schema.Literal(
  "watching",
  "hunch",
  "followUp",
  "fact",
  "instruction",
  "preference",
);

export type CircleAgentNoteKind = typeof CircleAgentNoteKindSchema.Type;

export const CircleAgentNoteAudienceSchema = Schema.Literal("workspace", "circle");

export type CircleAgentNoteAudience = typeof CircleAgentNoteAudienceSchema.Type;

export const ProactiveReadSourceSchema = Schema.Literal("composio", "mcp", "integration");

export type ProactiveReadSource = typeof ProactiveReadSourceSchema.Type;

export const NOTE_TEXT_MAX_LENGTH = 400;

export const NoteTextSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(NOTE_TEXT_MAX_LENGTH),
  Schema.annotations({
    identifier: "CircleAgentNoteText",
    description: "One note in the Reintersect notepad, trimmed, 1 to 400 characters.",
  }),
);

export type NoteText = typeof NoteTextSchema.Type;

export const CIRCLE_NOTE_ACTIVE_CAP = 50;
export const WORKSPACE_NOTE_ACTIVE_CAP = 100;
export const CIRCLE_ROUTINE_CAP = 5;
export const WORKSPACE_ROUTINE_CAP = 25;
export const CIRCLE_WATCH_CAP = 5;
export const WORKSPACE_WATCH_CAP = 25;
export const NOTEPAD_PREVIEW_LIMIT = 5;
export const NOTEPAD_PAGE_SIZE = 50;
export const NOTE_DONE_RETENTION = Duration.days(14);
export const WATCH_TERMS_MAX = 8;
export const ROUTINE_TITLE_MAX = 60;
export const ROUTINE_INSTRUCTION_MAX = 500;
export const WATCH_TOPIC_MAX = 120;
export const WATCH_DESCRIPTION_MAX = 400;
