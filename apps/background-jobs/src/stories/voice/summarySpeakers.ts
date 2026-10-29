import type { CallSummary, CallSummaryItem } from "@reintersect/calls";
import type { CallSpeakerRow } from "./speakers.ts";
import type { StoryEvidenceSpeaker } from "./types.ts";
import {
  callSummaryItemCredit,
  callSummaryItemText,
  participantIdByHandle,
  resolveSummaryHandles,
  summaryItemProbable,
} from "@reintersect/calls";
import { Array, HashMap, Option, pipe } from "effect";
import { callSpeakersOf, speakerLabel } from "./speakers.ts";

export interface SummaryHandleSpeakersOptions {
  readonly summary: CallSummary;
  readonly participants: ReadonlyArray<CallSpeakerRow>;
}

const NO_SPEAKER_IDS: ReadonlySet<string> = new Set();

const handleCredit = (probable: boolean) => (probable ? "probable" : "named");

const withHandleCredit = (speaker: StoryEvidenceSpeaker, probable: boolean) =>
  speaker.credit === "unknown"
    ? speaker
    : ({ ...speaker, credit: handleCredit(probable) } satisfies StoryEvidenceSpeaker);

export const summaryHandleSpeakers = ({ summary, participants }: SummaryHandleSpeakersOptions) => {
  const speakers = callSpeakersOf(participants);
  const options = {
    participants: Array.map(participants, (row) => ({
      ...row,
      personMemberId: row.person?.memberId ?? null,
    })),
    speakerIds: NO_SPEAKER_IDS,
    stored: summary.handles,
  };
  const handles = resolveSummaryHandles(options);

  return HashMap.fromIterable(
    Array.filterMap(Array.fromIterable(participantIdByHandle(options)), ([handle, participantId]) =>
      Option.map(
        HashMap.get(speakers, participantId),
        (speaker) =>
          [
            handle,
            withHandleCredit(
              speaker,
              summaryItemProbable({ handle, segmentSeqs: [], handles, participants, segments: [] }),
            ),
          ] as const,
      ),
    ),
  );
};

export const itemSpeaker = (
  speakers: HashMap.HashMap<string, StoryEvidenceSpeaker>,
  item: CallSummaryItem,
) =>
  pipe(
    Option.fromNullable(callSummaryItemCredit(item)),
    Option.flatMap((handle) => HashMap.get(speakers, handle)),
  );

export const creditedItemText = (
  speakers: HashMap.HashMap<string, StoryEvidenceSpeaker>,
  item: CallSummaryItem,
) =>
  Option.match(itemSpeaker(speakers, item), {
    onNone: () => callSummaryItemText(item),
    onSome: (speaker) => `${speakerLabel(speaker)}: ${callSummaryItemText(item)}`,
  });
