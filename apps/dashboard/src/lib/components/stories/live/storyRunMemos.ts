import type { VoiceLineView, VoiceSpeakerView } from "$lib/components/circleChat/tray/types";
import type { StoryMemoTurn } from "./types";
import { Array, Option } from "effect";
import { countsAsPerson } from "$lib/components/persons/voiceDisplay";

const sameSpeaker = (left: VoiceLineView, right: VoiceLineView) =>
  left.speaker?.id === right.speaker?.id;

const turnOf = (lines: Array.NonEmptyReadonlyArray<VoiceLineView>): StoryMemoTurn => ({
  key: Array.headNonEmpty(lines).seq,
  speaker: Array.headNonEmpty(lines).speaker,
  text: Array.join(
    Array.map(lines, ({ text }) => text.trim()),
    " ",
  ),
});

export const storyMemoTurns = (lines: ReadonlyArray<VoiceLineView>) =>
  Array.match(lines, {
    onEmpty: (): ReadonlyArray<StoryMemoTurn> => [],
    onNonEmpty: (spoken) => Array.map(Array.groupWith(spoken, sameSpeaker), turnOf),
  });

export const storyMemoOutsideSpeaker = (speaker: VoiceSpeakerView | undefined) =>
  speaker?.external === true && countsAsPerson(speaker.state)
    ? Option.fromNullable(speaker.personId)
    : Option.none<string>();
