import type { CallProcessingStatus } from "@reintersect/database/zero";
import type { QuotableSegment } from "@reintersect/voice";
import type {
  RecapSpeakerName,
  RecapVoice,
  RecapVoiceNames,
  RecapVoiceQuote,
  RecapVoiceParticipantSource as VoiceParticipantSource,
} from "./types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { pickQuotes } from "@reintersect/voice";
import { Array, Option, Order, pipe } from "effect";
import {
  countsAsPerson,
  oneVoicePerPerson,
  voiceDisplayState,
} from "$lib/components/persons/voiceDisplay";

export const RECAP_VOICES_ANCHOR = "voices";

const RECAP_SETTLED: ReadonlySet<CallProcessingStatus> = new Set(["ready", "skipped", "failed"]);

export const recapSettled = (processingStatus: CallProcessingStatus) =>
  RECAP_SETTLED.has(processingStatus);

interface VoiceSegmentSource extends QuotableSegment {
  readonly participantId: string;
}

const voiceState = ({ voiceResolution, person }: VoiceParticipantSource) =>
  voiceDisplayState(voiceResolution, person?.name ?? null);

const byNumber = Order.mapInput(Order.number, ({ number }: RecapVoice) => number);

const everyRecapVoice = (participants: ReadonlyArray<VoiceParticipantSource>) => {
  const voices = Array.filter(participants, ({ kind }) => kind === "voice");
  const numbers = voiceDisplayNumbers(voices);

  return Array.sort(
    Array.map(voices, (participant): RecapVoice => {
      const state = voiceState(participant);

      return {
        participantId: participant.id,
        number: numbers.get(participant.id) ?? (participant.voiceIndex ?? 0) + 1,
        personId: participant.personId,
        memberId: participant.memberId,
        name: participant.person?.name ?? null,
        state,
        clipKey: state === "named" ? null : participant.id,
      };
    }),
    byNumber,
  );
};

export const recapVoices = (participants: ReadonlyArray<VoiceParticipantSource>) =>
  oneVoicePerPerson(everyRecapVoice(participants));

export const voicesToName = (participants: ReadonlyArray<VoiceParticipantSource>) =>
  Array.filter(recapVoices(participants), ({ state }) => state !== "named").length;

export const namedMeanwhile = (voices: ReadonlyArray<RecapVoice>, opened: RecapVoice) =>
  pipe(
    Array.findFirst(voices, ({ participantId }) => participantId === opened.participantId),
    Option.filter(
      (current) =>
        countsAsPerson(current.state) &&
        (current.state !== opened.state || current.personId !== opened.personId),
    ),
    Option.flatMap(({ personId, name, memberId }) =>
      personId === null || name === null
        ? Option.none()
        : Option.some({ personId, name, memberId, detail: null, user: null }),
    ),
    Option.getOrNull,
  );

const namesGuest = ({
  kind,
  emailVerifiedAt,
  enrollsVoice,
  personId,
  voiceLabeledAt,
}: VoiceParticipantSource) =>
  kind === "guest" &&
  emailVerifiedAt === null &&
  !enrollsVoice &&
  (personId === null || voiceLabeledAt !== null);

interface RecapVoiceNamesOptions {
  readonly participants: ReadonlyArray<VoiceParticipantSource>;
  readonly callId: string;
  readonly teamId: string | null | undefined;
  readonly teamSlug: string;
  readonly viewerJoined: boolean;
}

export const recapVoiceNames = ({
  participants,
  callId,
  teamId,
  teamSlug,
  viewerJoined,
}: RecapVoiceNamesOptions): RecapVoiceNames | null => {
  if (!(teamId && viewerJoined)) return null;

  const voices = Array.map(
    everyRecapVoice(participants),
    ({ participantId, number, personId, name, state }): readonly [string, RecapSpeakerName] => [
      participantId,
      { target: { kind: "callParticipant", callId, participantId }, number, personId, name, state },
    ],
  );
  const guests = Array.map(
    Array.filter(participants, namesGuest),
    ({ id, personId, person }): readonly [string, RecapSpeakerName] => [
      id,
      {
        target: { kind: "callGuest", callId, participantId: id },
        number: null,
        personId,
        name: person?.name ?? null,
        state: personId === null ? "unnamed" : "named",
      },
    ],
  );

  return {
    voices: new Map([...voices, ...guests]),
    audience: { kind: "circle", teamId, teamSlug },
  };
};

export const voiceQuotes = (segments: ReadonlyArray<VoiceSegmentSource>) =>
  new Map(
    Array.map(
      Object.entries(Array.groupBy(segments, ({ participantId }) => participantId)),
      ([participantId, spoken]) =>
        [
          participantId,
          Array.map(
            pickQuotes({ segments: spoken }),
            ({ seq, startMs, text }): RecapVoiceQuote => ({ seq, startMs, text }),
          ),
        ] as const,
    ),
  );
