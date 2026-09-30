import { Option, Schema } from "effect";

export const MemorySourceKindLiteral = Schema.Literal(
  "agent_chat",
  "circle_conversation",
  "coding_session",
  "connector",
  "call_transcript",
);

export type MemoryExtractionSourceKind = typeof MemorySourceKindLiteral.Type;

export const MemoryMessageRoleSchema = Schema.Literal("person", "agent", "system", "tool");

export type MemoryMessageRole = typeof MemoryMessageRoleSchema.Type;

export const MemoryEvidenceTargetSchema = Schema.Literal("repository");

export const MemoryRepositoryOriginSchema = Schema.Literal("sandbox", "named");

export type MemoryRepositoryOrigin = typeof MemoryRepositoryOriginSchema.Type;

export const MEMORY_HANDLE_MAX_LENGTH = 16;

export const MemoryHandleSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(MEMORY_HANDLE_MAX_LENGTH),
);

export const MemoryIdentifierSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(240),
);

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

const isCalendarDate = (value: string) =>
  Option.match(Option.fromNullable(CALENDAR_DATE.exec(value)), {
    onNone: () => false,
    onSome: ([, year, month, day]) =>
      new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
        .toISOString()
        .startsWith(value),
  });

export const MemoryDateSchema = Schema.String.pipe(
  Schema.pattern(CALENDAR_DATE),
  Schema.filter(isCalendarDate, { message: () => "Expected a real calendar date in YYYY-MM-DD" }),
);

export const MemoryTimestampSchema = Schema.String.pipe(
  Schema.pattern(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2}))?$/u),
);
