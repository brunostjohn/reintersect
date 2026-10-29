import type { CallSummary, CallSummaryItem, CallSummaryTopic } from "@reintersect/calls";
import type {
  CorpusCall,
  CorpusCallItem,
  CorpusCallSummary,
  CorpusCallVoice,
  Speaker,
} from "#evals/stories/corpus/types";
import type { CallSpeakerRow } from "#stories/voice/speakers";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Array, HashMap, Option, Record } from "effect";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { distinctSpeakers } from "#stories/voice/speakers";
import {
  creditedItemText,
  itemSpeaker,
  summaryHandleSpeakers,
} from "#stories/voice/summarySpeakers";

export const GUESSED_VOICE_INDEX = 0;

const SUMMARY_CITE = "s0";

const handleOf = (index: number) => `m${index + 1}`;

export const meetingVoices = (callId: string, speakers: ReadonlyArray<Speaker>) =>
  Array.map(
    speakers,
    ({ id, name }, index): CorpusCallVoice => ({
      id: `${callId}-voice-${index + 1}`,
      speaker: { id, name },
      resolution: index === GUESSED_VOICE_INDEX ? "auto" : "confirmed",
      labeledAtMs: Option.none(),
    }),
  );

export interface CreditedItemsOptions {
  readonly texts: ReadonlyArray<string>;
  readonly voices: ReadonlyArray<CorpusCallVoice>;
  readonly topicIndex: number;
}

export const creditedItems = ({ texts, voices, topicIndex }: CreditedItemsOptions) =>
  Array.map(texts, (text, itemIndex) => ({
    text,
    voiceId: Option.map(
      Array.get(voices, (topicIndex * texts.length + itemIndex) % Math.max(voices.length, 1)),
      ({ id }) => id,
    ),
  }));

export const guessedVoices = ({ voices }: CorpusCall) =>
  Array.filter(voices, ({ resolution }) => resolution === "auto");

const callRowsOf = (call: CorpusCall) =>
  Array.map(
    call.voices,
    (voice, index): CallSpeakerRow => ({
      id: voice.id,
      kind: "voice",
      guestName: null,
      memberId: voice.speaker.id,
      personId: corpusPersonId(voice.speaker.id),
      deviceParticipantId: `${call.id}-room`,
      voiceIndex: index,
      voiceResolution: voice.resolution,
      voiceLabeledAt: Option.getOrNull(Option.map(voice.labeledAtMs, (atMs) => new Date(atMs))),
      firstJoinedAt: null,
      createdAt: new Date(call.startedAtMs),
      actor: null,
      person: { name: voice.speaker.name, memberId: voice.speaker.id, mergedIntoId: null },
      member: { user: { name: voice.speaker.name, firstName: null, lastName: null } },
    }),
  );

const summaryItem = (handles: HashMap.HashMap<string, string>, { text, voiceId }: CorpusCallItem) =>
  Option.match(
    Option.flatMap(voiceId, (id) => HashMap.get(handles, id)),
    {
      onNone: (): CallSummaryItem => ({ _tag: "point", text, cites: [SUMMARY_CITE], details: [] }),
      onSome: (handle): CallSummaryItem => ({
        _tag: "claim",
        text,
        cites: [SUMMARY_CITE],
        statedBy: handle,
      }),
    },
  );

const productionSummary = (
  call: CorpusCall,
  { headline, topics }: CorpusCallSummary,
): CallSummary => {
  const handles = HashMap.fromIterable(
    Array.map(call.voices, ({ id }, index) => [id, handleOf(index)] as const),
  );

  return {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    handles: Record.fromEntries(
      Array.map(call.voices, ({ id }, index) => [handleOf(index), [id]] as const),
    ),
    headline,
    overview: { text: headline, cites: [SUMMARY_CITE] },
    purposes: ["sync"],
    counterpart: null,
    nextSteps: [],
    topics: Array.map(
      topics,
      ({ title, items }): CallSummaryTopic => ({
        title,
        purpose: "sync",
        items: Array.map(items, (item) => summaryItem(handles, item)),
      }),
    ),
  };
};

export const corpusCallTopics = (call: CorpusCall) =>
  Array.flatMap(Option.toArray(call.summary), (corpusSummary) => {
    const summary = productionSummary(call, corpusSummary);
    const speakers = summaryHandleSpeakers({ summary, participants: callRowsOf(call) });

    return Array.map(summary.topics, ({ title, items }) => ({
      title,
      items: Array.map(items, (item) => creditedItemText(speakers, item)),
      speakers: distinctSpeakers(
        Array.getSomes(Array.map(items, (item) => itemSpeaker(speakers, item))),
      ),
    }));
  });
