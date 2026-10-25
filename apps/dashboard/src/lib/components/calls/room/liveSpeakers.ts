import type { CallTrackVoices, CallTranscriptLine, CallVoice } from "$lib/components/calls/types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Order, pipe } from "effect";
import {
  countsAsPerson,
  oneVoicePerPerson,
  voiceDisplayState,
} from "$lib/components/persons/voiceDisplay";

const byDeviceThenIndex = Order.combine(
  Order.mapInput(Order.string, (voice: CallVoice) => voice.deviceIdentity),
  Order.mapInput(Order.number, (voice: CallVoice) => voice.index),
);

const displayState = ({ resolution, name }: CallVoice) => voiceDisplayState(resolution, name);

export const isNamedVoice = (voice: CallVoice) => countsAsPerson(displayState(voice));

export const liveVoiceNumbers = (voices: readonly CallVoice[]) =>
  voiceDisplayNumbers(
    Array.map(voices, ({ voiceIdentity, deviceIdentity, index }) => ({
      id: voiceIdentity,
      deviceParticipantId: deviceIdentity,
      voiceIndex: index,
    })),
  );

export const voiceLabel = (
  voice: Pick<CallVoice, "index" | "voiceIdentity">,
  numbers: ReadonlyMap<string, number>,
) => m.calls_room_voice_label({ number: numbers.get(voice.voiceIdentity) ?? voice.index + 1 });

export const voiceName = (voice: CallVoice, numbers: ReadonlyMap<string, number>) =>
  isNamedVoice(voice) && voice.name !== null ? voice.name : voiceLabel(voice, numbers);

export const attributedVoiceName = (voice: CallVoice, numbers: ReadonlyMap<string, number>) =>
  displayState(voice) === "probable" && voice.name !== null
    ? m.calls_room_voice_probably({ name: voice.name })
    : voiceName(voice, numbers);

export const upsertVoice = (voices: readonly CallVoice[], voice: CallVoice) =>
  pipe(
    voices,
    Array.filter(({ voiceIdentity }) => voiceIdentity !== voice.voiceIdentity),
    Array.append(voice),
    Array.sort(byDeviceThenIndex),
  );

export const voicesOfDevice = (voices: readonly CallVoice[], deviceIdentity: string) =>
  Array.filter(voices, (voice) => voice.deviceIdentity === deviceIdentity);

export const oneFacePerPerson = (voices: readonly CallVoice[]) =>
  Array.map(
    oneVoicePerPerson(
      Array.map(voices, (voice) => ({
        voice,
        personId: voice.personId,
        state: displayState(voice),
      })),
    ),
    ({ voice }) => voice,
  );

export const faceIdentity = (voices: readonly CallVoice[], identity: string | null) =>
  pipe(
    Array.findFirst(voices, ({ voiceIdentity }) => voiceIdentity === identity),
    Option.filter(isNamedVoice),
    Option.flatMapNullable(({ personId }) => personId),
    Option.flatMap((personId) =>
      Array.findFirst(
        oneFacePerPerson(voices),
        (face) => face.personId === personId && isNamedVoice(face),
      ),
    ),
    Option.map(({ voiceIdentity }) => voiceIdentity),
    Option.getOrElse(() => identity),
  );

export const isMultiVoiceDevice = (
  trackModes: readonly CallTrackVoices[] | null,
  deviceIdentity: string,
) =>
  Array.some(
    trackModes ?? [],
    (track) => track.deviceIdentity === deviceIdentity && track.mode === "multi",
  );

export const renameVoiceLines = (
  lines: readonly CallTranscriptLine[],
  voices: readonly CallVoice[],
) => {
  if (voices.length === 0) return lines;

  const numbers = liveVoiceNumbers(voices);
  const names = new Map(
    Array.map(voices, (voice) => [voice.voiceIdentity, attributedVoiceName(voice, numbers)]),
  );

  return Array.map(lines, (line) => {
    const name = names.get(line.participantIdentity);

    return name === undefined || name === line.name ? line : { ...line, name };
  });
};

export const unattributedRoomLines = (
  lines: readonly CallTranscriptLine[],
  trackModes: readonly CallTrackVoices[] | null,
) => {
  const rooms = new Set(
    Array.filterMap(trackModes ?? [], ({ deviceIdentity, mode }) =>
      mode === "multi" ? Option.some(deviceIdentity) : Option.none(),
    ),
  );

  if (rooms.size === 0) return lines;

  const name = m.calls_room_someone();

  return Array.map(lines, (line) =>
    rooms.has(line.participantIdentity) && line.name !== name ? { ...line, name } : line,
  );
};

interface CurrentVoiceOptions {
  readonly lines: readonly CallTranscriptLine[];
  readonly voices: readonly CallVoice[];
}

export const currentVoiceIdentity = ({ lines, voices }: CurrentVoiceOptions) => {
  const identities = new Set(Array.map(voices, ({ voiceIdentity }) => voiceIdentity));

  return pipe(
    lines,
    Array.findLast((line) => identities.has(line.participantIdentity)),
    Option.map(({ participantIdentity }) => participantIdentity),
    Option.getOrNull,
  );
};
