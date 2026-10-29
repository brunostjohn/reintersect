import type { StoryReadDraft } from "#stories/write/loopTypes";
import { PrismaService } from "@reintersect/database";
import { callSourceKey, type StoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashMap, Option } from "effect";
import { timelineOrigin } from "#memory/callTurns";
import { callSpeakersOf } from "#stories/voice/speakers";
import {
  CALL_SELECT,
  callProvenance,
  SEGMENT_SELECT,
  segmentSpeakers,
} from "#stories/write/evidence/calls";
import { cutExcerpt } from "#stories/write/evidence/excerpt";

export const callSegmentKey = (callId: string, seq: number) => `${callId}:${seq}`;

export interface CallSegmentDraftsOptions {
  readonly organizationId: string;
  readonly callId: string;
  readonly seqs: ReadonlyArray<number>;
  readonly gate: StoryGate | null;
}

export const loadCallSegmentDrafts = Effect.fn("stories.write.read.callSegments")(function* ({
  organizationId,
  callId,
  seqs,
  gate,
}: CallSegmentDraftsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(seqs)) return HashMap.empty<string, StoryReadDraft>();

  const found = yield* db.call
    .findFirst({
      where: { id: callId, organizationId, recapDeletedAt: null },
      select: CALL_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return HashMap.empty<string, StoryReadDraft>();

  const call = found.value;
  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion: call.transcriptVersion, seq: { in: Array.dedupe(seqs) } },
    select: SEGMENT_SELECT,
  });

  const speakers = callSpeakersOf(call.participants);

  return HashMap.fromIterable(
    Array.filterMap(segments, (segment) =>
      Option.map(
        callProvenance({ call, segment, gate, speakers }),
        (provenance) =>
          [
            callSegmentKey(callId, segment.seq),
            {
              kind: "callSegment",
              provenance,
              gate,
              at: DateTime.unsafeFromDate(new Date(timelineOrigin(call) + segment.startMs)),
              authorMemberId: null,
              sourceKey: callSourceKey(callId),
              excerpt: cutExcerpt(segment.text),
              phase: null,
              speakers: segmentSpeakers(speakers, segment),
            } satisfies StoryReadDraft,
          ] as const,
      ),
    ),
  );
});
