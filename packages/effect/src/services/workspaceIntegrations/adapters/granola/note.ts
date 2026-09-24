import type { ConnectorResourceSnapshot } from "#schema/connectorResources";
import type { GranolaReferenceDetails } from "#schema/externalReferences/granola";
import type { GranolaNote } from "#services/granola/index";
import { Array, Effect, Option, pipe, type Redacted } from "effect";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceGranolaDetailsSchema,
} from "#schema/connectorResources";
import { granolaShareUrl, parseGranolaDocumentUrl } from "#schema/externalReferences/granola";
import { GranolaClient } from "#services/granola/index";
import { granolaAdapterError } from "#services/workspaceIntegrations/adapters/granola/failures";

const GRANOLA_DESCRIPTION_LIMIT = 2000;

const GRANOLA_TEXT_LIMIT = 256;

const GRANOLA_LIST_LIMIT = 50;

const MILLIS_PER_MINUTE = 60_000;

const MEETING_TITLE_FALLBACK = "Meeting";

export const nonEmpty = (value: string | null | undefined) =>
  Option.filter(Option.fromNullable(value), (text) => text.trim().length > 0);

const LINE_INDENT = /^[^\S\n]*/u;

const INLINE_SPACE_RUN = /[^\S\n]+/gu;

const BLANK_LINE_RUN = /\n{3,}/gu;

const collapsedLine = (line: string) => {
  const indent = LINE_INDENT.exec(line)?.[0] ?? "";
  const body = line.slice(indent.length).replace(INLINE_SPACE_RUN, " ").trimEnd();

  return body === "" ? "" : `${indent.replaceAll("\t", "  ")}${body}`;
};

const structured = (text: string) =>
  text
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n")
    .map(collapsedLine)
    .join("\n")
    .replace(BLANK_LINE_RUN, "\n\n")
    .trim();

const capped = (text: string) => {
  if (text.length <= GRANOLA_DESCRIPTION_LIMIT) return text;

  const head = text.slice(0, GRANOLA_DESCRIPTION_LIMIT);
  const lineBoundary = head.lastIndexOf("\n");
  const boundary = lineBoundary > 0 ? lineBoundary : head.lastIndexOf(" ");

  return (boundary > 0 ? head.slice(0, boundary) : head).trimEnd();
};

const bounded = (text: string) => capped(structured(text));

export const meetingTitle = (note: {
  readonly title?: string | null;
  readonly calendar_event?: { readonly event_title?: string | null } | null;
}) =>
  Option.getOrElse(
    Option.orElse(nonEmpty(note.title), () => nonEmpty(note.calendar_event?.event_title)),
    () => MEETING_TITLE_FALLBACK,
  );

const noteDescription = (note: GranolaNote) =>
  pipe(
    Option.orElse(nonEmpty(note.summary_markdown), () => nonEmpty(note.summary_text)),
    Option.match({ onNone: () => "", onSome: bounded }),
  );

export const meetingUrl = (note: { readonly id: string; readonly web_url?: string | null }) =>
  Option.getOrElse(nonEmpty(note.web_url), () => granolaShareUrl(note.id));

const shortText = (value: string) => value.slice(0, GRANOLA_TEXT_LIMIT);

const noteAttendees = (note: GranolaNote) =>
  Array.map(Array.take(note.attendees, GRANOLA_LIST_LIMIT), ({ email, name }) => ({
    name: Option.getOrNull(Option.map(nonEmpty(name), shortText)),
    ...Option.match(Option.map(nonEmpty(email), shortText), {
      onNone: () => ({}),
      onSome: (address) => ({ email: address }),
    }),
  }));

const meetingMinutes = (note: GranolaNote) => {
  const window = Option.all([
    nonEmpty(note.calendar_event?.scheduled_start_time),
    nonEmpty(note.calendar_event?.scheduled_end_time),
  ]);

  return Option.getOrNull(
    Option.filter(
      Option.map(window, ([start, end]) =>
        Math.round((Date.parse(end) - Date.parse(start)) / MILLIS_PER_MINUTE),
      ),
      (minutes) => Number.isFinite(minutes) && minutes >= 0,
    ),
  );
};

const granolaMeetingFields = (note: GranolaNote) => ({
  noteId: note.id,
  folderIds: Array.map(note.folder_membership, ({ id }) => id),
  folderNames: Array.map(Array.take(note.folder_membership, GRANOLA_LIST_LIMIT), ({ name }) =>
    shortText(name),
  ),
  attendees: noteAttendees(note),
  calendarTitle: Option.getOrNull(
    Option.map(nonEmpty(note.calendar_event?.event_title), shortText),
  ),
  startedAt: Option.getOrNull(nonEmpty(note.calendar_event?.scheduled_start_time)),
  durationMinutes: meetingMinutes(note),
  transcriptAvailable: (note.transcript?.length ?? 0) > 0,
  ...Option.match(parseGranolaDocumentUrl(meetingUrl(note)), {
    onNone: () => ({}),
    onSome: (documentId) => ({ documentId }),
  }),
});

export const granolaNoteReferenceDetails = (note: GranolaNote): GranolaReferenceDetails => ({
  provider: "granola",
  identifier: note.id,
  url: meetingUrl(note),
  title: meetingTitle(note),
  description: Option.getOrNull(nonEmpty(noteDescription(note))),
  ...granolaMeetingFields(note),
});

export const granolaNoteSnapshot = (note: GranolaNote): ConnectorResourceSnapshot => ({
  url: meetingUrl(note),
  title: meetingTitle(note),
  description: noteDescription(note),
  state: null,
  authorLogin: null,
  authorName: note.owner.name,
  authorAvatarUrl: null,
  externalCreatedAt: new Date(note.created_at),
  externalUpdatedAt: new Date(note.updated_at),
  details: ConnectorResourceGranolaDetailsSchema.make({
    version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    ...granolaMeetingFields(note),
  }),
});

export interface GetGranolaNoteSnapshotOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly noteId: string;
}

export const getGranolaNoteSnapshot = Effect.fn("workspaceIntegrations.granolaNote.getSnapshot")(
  function* ({ apiKey, noteId }: GetGranolaNoteSnapshotOptions) {
    const granola = yield* GranolaClient;

    return yield* granola.getNote({ apiKey, noteId }).pipe(
      Effect.mapError(granolaAdapterError),
      Effect.map(({ note }) => granolaNoteSnapshot(note)),
    );
  },
);

export const getGranolaShareDocumentId = Effect.fn(
  "workspaceIntegrations.granolaNote.getShareDocumentId",
)(function* (shareToken: string) {
  const granola = yield* GranolaClient;

  return yield* granola.resolveShareToken(shareToken).pipe(Effect.mapError(granolaAdapterError));
});
