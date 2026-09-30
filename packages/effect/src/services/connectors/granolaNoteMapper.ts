import type { ConnectorAuthor, ConnectorMemoryEvent } from "#schema/connectorEvents";
import type { GranolaWebhookEventType } from "#schema/integrations";
import { Array, HashMap, Match, Option } from "effect";
import { granolaMeetingRef } from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import {
  meetingTitle,
  meetingUrl,
  nonEmpty,
} from "#services/workspaceIntegrations/adapters/granola/note";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorBodyLinks, connectorComment } from "./comments";

export interface GranolaPersonInput {
  readonly name?: string | null;
  readonly email?: string | null;
}

export interface GranolaNoteInput {
  readonly id: string;
  readonly title?: string | null;
  readonly owner?: GranolaPersonInput | null;
  readonly attendees?: ReadonlyArray<GranolaPersonInput> | null;
  readonly calendar_event?: { readonly event_title?: string | null } | null;
  readonly folder_membership?: ReadonlyArray<{ readonly id: string }> | null;
  readonly summary_text?: string | null;
  readonly summary_markdown?: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly web_url?: string | null;
}

export interface GranolaTranscriptSegmentInput {
  readonly speaker: { readonly source: string; readonly attribution?: string | null };
  readonly text: string;
  readonly start_time: string;
}

export interface GranolaTranscriptTurn {
  readonly speaker: string;
  readonly text: string;
  readonly startTime: string;
}

const speakerOf = ({ speaker }: GranolaTranscriptSegmentInput) =>
  Option.getOrElse(nonEmpty(speaker.attribution), () => speaker.source);

const turnOf = (segment: GranolaTranscriptSegmentInput): GranolaTranscriptTurn => ({
  speaker: speakerOf(segment),
  text: segment.text.trim(),
  startTime: segment.start_time,
});

export const coalesceTranscript = (segments: ReadonlyArray<GranolaTranscriptSegmentInput>) =>
  Array.reduce(segments, Array.empty<GranolaTranscriptTurn>(), (turns, segment) => {
    const turn = turnOf(segment);

    return Option.match(Array.last(turns), {
      onNone: () => Array.append(turns, turn),
      onSome: (previous) =>
        previous.speaker === turn.speaker
          ? Array.append(Array.dropRight(turns, 1), {
              ...previous,
              text: `${previous.text} ${turn.text}`.trim(),
            })
          : Array.append(turns, turn),
    });
  });

const attendeeEmailsByName = (note: GranolaNoteInput) =>
  HashMap.fromIterable(
    Array.filterMap(note.attendees ?? [], (attendee) =>
      Option.map(
        Option.all([nonEmpty(attendee.name), nonEmpty(attendee.email)]),
        ([name, email]) => [name.trim().toLowerCase(), email.trim()] as const,
      ),
    ),
  );

const turnAuthor = (emails: HashMap.HashMap<string, string>, speaker: string): ConnectorAuthor => ({
  name: speaker,
  ...optionalField("email", Option.getOrUndefined(HashMap.get(emails, speaker.toLowerCase()))),
});

const meetingBody = (note: GranolaNoteInput) =>
  Option.getOrElse(
    Option.orElse(nonEmpty(note.summary_markdown), () => nonEmpty(note.summary_text)),
    () => "",
  );

const granolaAction = Match.type<GranolaWebhookEventType>().pipe(
  Match.when("note.generated", () => "generated"),
  Match.when("note.edited", () => "edited"),
  Match.when("note.access_granted", () => "access_granted"),
  Match.exhaustive,
);

export interface GranolaNoteMapOptions {
  readonly note: GranolaNoteInput;
  readonly transcript: ReadonlyArray<GranolaTranscriptSegmentInput>;
  readonly eventId: string;
  readonly eventType: GranolaWebhookEventType;
}

export const mapGranolaNote = ({ eventId, eventType, note, transcript }: GranolaNoteMapOptions) => {
  const turns = coalesceTranscript(transcript);
  const emails = attendeeEmailsByName(note);
  const body = meetingBody(note);

  return {
    provider: "granola",
    externalRef: granolaMeetingRef({ noteId: note.id, createdAt: note.created_at }),
    eventId,
    action: granolaAction(eventType),
    title: meetingTitle(note),
    body,
    comments: Array.map(turns, (turn) =>
      connectorComment({
        author: turnAuthor(emails, turn.speaker),
        body: turn.text,
        createdAt: turn.startTime,
      }),
    ),
    author: connectorAuthor(note.owner),
    url: meetingUrl(note),
    createdAt: note.created_at,
    updatedAt: note.updated_at,
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [body, ...Array.map(turns, ({ text }) => text)],
    }),
    bodyLinks: connectorBodyLinks([body]),
    granola: {
      noteId: note.id,
      folderIds: Array.map(note.folder_membership ?? [], ({ id }) => id),
    },
  } satisfies ConnectorMemoryEvent;
};
