import type { TimedSpeakerSpan } from "@reintersect/voice";
import type { LiveVoice, RoomSegment, SegmentMove, VoiceMerge, VoicePlan } from "./types.ts";
import { isHeldResolution, majoritySpeaker } from "@reintersect/voice";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";

export const isHeldVoice = ({ resolution }: Pick<LiveVoice, "resolution">) =>
  isHeldResolution(resolution);

interface VoiceWeight {
  readonly speaker: number;
  readonly participantId: string;
  readonly weightMs: number;
}

const byHeaviest = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ weightMs }: VoiceWeight) => weightMs)),
  Order.combine(
    Order.mapInput(Order.number, ({ speaker }: VoiceWeight) => speaker),
    Order.mapInput(Order.string, ({ participantId }: VoiceWeight) => participantId),
  ),
);

interface Assignment {
  readonly bySpeaker: HashMap.HashMap<number, string>;
  readonly taken: HashSet.HashSet<string>;
}

const EMPTY_ASSIGNMENT: Assignment = { bySpeaker: HashMap.empty(), taken: HashSet.empty() };

const assignHeaviest = (weights: ReadonlyArray<VoiceWeight>) =>
  Array.reduce(Array.sort(weights, byHeaviest), EMPTY_ASSIGNMENT, (state, weight) =>
    HashMap.has(state.bySpeaker, weight.speaker) || HashSet.has(state.taken, weight.participantId)
      ? state
      : {
          bySpeaker: HashMap.set(state.bySpeaker, weight.speaker, weight.participantId),
          taken: HashSet.add(state.taken, weight.participantId),
        },
  );

export interface PlanVoicesOptions {
  readonly segments: ReadonlyArray<RoomSegment>;
  readonly speakerSpans: ReadonlyArray<TimedSpeakerSpan>;
  readonly voices: ReadonlyArray<LiveVoice>;
  readonly newVoiceIds: ReadonlyMap<number, string>;
}

export const planVoices = ({
  segments,
  speakerSpans,
  voices,
  newVoiceIds,
}: PlanVoicesOptions): VoicePlan => {
  const live = HashMap.fromIterable(Array.map(voices, (voice) => [voice.participantId, voice]));
  const majorities = Array.map(segments, (segment) => ({
    segment,
    speaker: Option.fromNullable(
      majoritySpeaker({ startMs: segment.startMs, endMs: segment.endMs, spans: speakerSpans }),
    ),
  }));
  const weights = pipe(
    majorities,
    Array.filterMap(({ segment, speaker }) =>
      Option.map(
        Option.filter(speaker, () => HashMap.has(live, segment.participantId)),
        (found) => ({ speaker: found, segment }),
      ),
    ),
    Array.groupBy(({ speaker, segment }) => `${speaker}:${segment.participantId}`),
    Record.values,
    Array.map(
      (group): VoiceWeight => ({
        speaker: Array.headNonEmpty(group).speaker,
        participantId: Array.headNonEmpty(group).segment.participantId,
        weightMs: Array.reduce(
          group,
          0,
          (total, { segment }) => total + segment.endMs - segment.startMs,
        ),
      }),
    ),
  );
  const assignment = assignHeaviest(weights);
  const heard = pipe(
    Array.getSomes(Array.map(majorities, ({ speaker }) => speaker)),
    Array.dedupe,
    Array.sort(Order.number),
  );
  const created = Array.filter(heard, (speaker) => !HashMap.has(assignment.bySpeaker, speaker));
  const voiceOf = HashMap.union(
    assignment.bySpeaker,
    HashMap.fromIterable(
      Array.filterMap(created, (speaker) =>
        Option.map(Option.fromNullable(newVoiceIds.get(speaker)), (id) => [speaker, id] as const),
      ),
    ),
  );
  const merges = Array.filterMap(voices, (voice): Option.Option<VoiceMerge> => {
    if (isHeldVoice(voice) || HashSet.has(assignment.taken, voice.participantId)) {
      return Option.none();
    }

    return pipe(
      Array.filter(weights, ({ participantId }) => participantId === voice.participantId),
      Array.sort(byHeaviest),
      Array.head,
      Option.flatMap(({ speaker }) => HashMap.get(voiceOf, speaker)),
      Option.filter((into) => into !== voice.participantId),
      Option.map((into) => ({ from: voice.participantId, into })),
    );
  });
  const merged = HashMap.fromIterable(Array.map(merges, ({ from, into }) => [from, into] as const));
  const held = (participantId: string) =>
    Option.exists(HashMap.get(live, participantId), isHeldVoice);
  const moves = Array.filterMap(majorities, ({ segment, speaker }): Option.Option<SegmentMove> => {
    if (held(segment.participantId)) return Option.none();

    const target = pipe(
      Option.flatMap(speaker, (found) => HashMap.get(voiceOf, found)),
      Option.orElse(() => HashMap.get(merged, segment.participantId)),
      Option.getOrElse(() => segment.participantId),
    );

    return Option.liftPredicate(
      { segmentId: segment.id, participantId: target },
      () => target !== segment.participantId,
    );
  });

  return {
    voices: new Map(HashMap.toEntries(voiceOf)),
    created,
    merges,
    moves,
  };
};
