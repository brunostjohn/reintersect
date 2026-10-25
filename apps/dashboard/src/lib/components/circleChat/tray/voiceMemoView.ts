import type { VoiceMemoItem } from "@reintersect/voice";
import type { PersonPromiseView } from "$lib/components/persons/types";
import type {
  VoiceItemView,
  VoiceLineView,
  VoiceMemoPhase,
  VoiceMemoSegmentSource,
  VoiceMemoSource,
  VoiceMemoSpeakerSource,
  VoiceMemoView,
  VoiceSpeakerView,
  VoiceTopicLinkView,
} from "./types";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { Array, Option, Order, pipe, Schema } from "effect";
import { externalPromiseView } from "$lib/components/persons/personCardView";
import {
  countsAsPerson,
  oneVoicePerPerson,
  voiceDisplayState,
} from "$lib/components/persons/voiceDisplay";

export const VOICE_DO_IT_PAD_MS = 20_000;

const ACTIONABLE_KINDS: ReadonlySet<string> = new Set(["action", "ask"]);

const TopicEventSchema = Schema.Struct({
  rootPostId: Schema.String,
  voiceMemoTopicIndex: Schema.optional(Schema.NullOr(Schema.Number)),
});

export const PENDING_MEMO_VIEW: VoiceMemoView = {
  memoId: null,
  senderMemberId: null,
  phase: "pending",
  headline: null,
  gist: null,
  speakers: [],
  showSpeakers: false,
  lines: [],
  items: [],
  topics: [],
};

const phaseOf = ({ status }: VoiceMemoSource): VoiceMemoPhase => {
  if (status === "ready") return "ready";
  if (status === "failed") return "failed";

  return "pending";
};

const speakerView =
  (senderMemberId: string) =>
  (speaker: VoiceMemoSpeakerSource): VoiceSpeakerView => {
    const state = voiceDisplayState(speaker.resolution, speaker.person?.name ?? null);
    const person = state === "unnamed" ? null : (speaker.person ?? null);

    return {
      id: speaker.id,
      number: speaker.index + 1,
      state,
      personId: person === null ? null : (person.mergedIntoId ?? person.id),
      memberId: person?.memberId ?? null,
      name: person?.name ?? null,
      external: person?.kind === "external",
      isSender: countsAsPerson(state) && person?.memberId === senderMemberId,
      user: person?.member?.user ?? null,
    };
  };

const topicPostIds = (events: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Array(TopicEventSchema))(events),
    Option.getOrElse((): ReadonlyArray<typeof TopicEventSchema.Type> => []),
    Array.sort(
      Order.mapInput(Order.number, (event: typeof TopicEventSchema.Type) =>
        Option.getOrElse(Option.fromNullable(event.voiceMemoTopicIndex), () => 0),
      ),
    ),
    Array.map(({ rootPostId }) => rootPostId),
    Array.dedupe,
  );

export const memoTopicPostIds = (memos: ReadonlyArray<VoiceMemoSource>) =>
  Array.dedupe(
    Array.flatMap(memos, (memo) => (memo.status === "ready" ? topicPostIds(memo.topicEvents) : [])),
  );

interface TopicLinkOptions {
  readonly events: unknown;
  readonly filedPostId: string | null;
  readonly titles: ReadonlyArray<VoiceTopicLinkView>;
}

const topicLinks = ({ events, filedPostId, titles }: TopicLinkOptions) =>
  Array.filterMap(topicPostIds(events), (postId) =>
    postId === filedPostId
      ? Option.none()
      : Array.findFirst(titles, (topic) => topic.postId === postId),
  );

interface ItemOptions {
  readonly memo: VoiceMemoSource;
  readonly byIndex: ReadonlyMap<number, VoiceSpeakerView>;
  readonly promises: ReadonlyMap<string, PersonPromiseView>;
}

const promisesByKey = (memo: VoiceMemoSource) =>
  new Map(
    Array.filterMap(memo.promises ?? [], (promise) =>
      Option.map(externalPromiseView(promise), (view) => [promise.sourceKey, view] as const),
    ),
  );

const itemView =
  ({ memo, byIndex, promises }: ItemOptions) =>
  (item: VoiceMemoItem, position: number): VoiceItemView => {
    const segment = Array.findFirst(memo.segments, ({ seq }) => seq === item.segmentSeq);
    const personIndex = item.kind === "action" ? item.owner : item.addressee;
    const promiseKey = `memo:${memo.id}:${item.segmentSeq}`;

    return {
      key: `${item.segmentSeq}:${item.kind}:${position}`,
      kind: item.kind === "action" ? "action" : "ask",
      text: item.text,
      person: personIndex === null ? undefined : byIndex.get(personIndex),
      atMs: Option.getOrNull(Option.map(segment, ({ startMs }) => startMs)),
      window: Option.getOrNull(
        Option.map(segment, ({ startMs, endMs }) => ({
          fromMs: Math.max(0, startMs - VOICE_DO_IT_PAD_MS),
          toMs: Math.min(memo.durationMs, Math.max(startMs, endMs) + VOICE_DO_IT_PAD_MS),
        })),
      ),
      promise: item.kind === "action" ? (promises.get(promiseKey) ?? null) : null,
    };
  };

const comparableSentence = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .replace(/[\s.!?…]+$/u, "");

export interface VoiceMemoViewOptions {
  readonly memo: VoiceMemoSource | undefined;
  readonly filedPostId: string | null;
  readonly topicTitles?: ReadonlyArray<VoiceTopicLinkView> | undefined;
}

export const voiceMemoView = ({
  memo,
  filedPostId,
  topicTitles = [],
}: VoiceMemoViewOptions): VoiceMemoView => {
  if (memo === undefined) return PENDING_MEMO_VIEW;

  const phase = phaseOf(memo);
  const speakers = Array.map(
    Array.sort(
      memo.speakers,
      Order.mapInput(Order.number, ({ index }: VoiceMemoSpeakerSource) => index),
    ),
    speakerView(memo.senderMemberId),
  );
  const byId = new Map(Array.map(speakers, (speaker) => [speaker.id, speaker] as const));
  const byIndex = new Map(Array.map(speakers, (speaker) => [speaker.number - 1, speaker] as const));
  const lines = Array.map(
    Array.sort(
      memo.segments,
      Order.mapInput(Order.number, ({ seq }: VoiceMemoSegmentSource) => seq),
    ),
    ({ seq, startMs, text, speakerId }): VoiceLineView => ({
      seq,
      startMs,
      text,
      speaker: byId.get(speakerId),
    }),
  );
  const summary =
    phase === "ready"
      ? Schema.decodeUnknownOption(VoiceMemoSummarySchema)(memo.summary)
      : Option.none();
  const promises = promisesByKey(memo);
  const items = Option.match(summary, {
    onNone: () => [],
    onSome: ({ items: summaryItems }) =>
      Array.map(
        Array.filter(summaryItems, ({ kind }) => ACTIONABLE_KINDS.has(kind)),
        itemView({ memo, byIndex, promises }),
      ),
  });
  const headline = Option.getOrElse(
    Option.orElse(
      Option.map(summary, ({ headline: title }) => title),
      () => Option.map(Array.head(lines), ({ text }) => text),
    ),
    () => null,
  );
  const faces = oneVoicePerPerson(speakers);
  const single = Array.head(faces);

  return {
    memoId: memo.id,
    senderMemberId: memo.senderMemberId,
    phase,
    headline: phase === "ready" ? headline : null,
    gist: Option.getOrNull(
      Option.filter(
        Option.map(summary, ({ gist }) => gist),
        (gist) => headline === null || comparableSentence(gist) !== comparableSentence(headline),
      ),
    ),
    speakers,
    showSpeakers: faces.length > 1 || Option.exists(single, (speaker) => !speaker.isSender),
    lines: phase === "ready" ? lines : [],
    items,
    topics:
      phase === "ready"
        ? topicLinks({ events: memo.topicEvents, filedPostId, titles: topicTitles })
        : [],
  };
};
