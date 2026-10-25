import type { ProbableParticipant, SummarySegmentSpeaker } from "@reintersect/calls";
import { CallSummarySchema, summaryCitedSeqs } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Effect, HashMap, HashSet, Option, pipe, Record, Schema } from "effect";

export interface VoicedCallSource {
  readonly id: string;
  readonly summary: unknown;
  readonly summaryVersion: number;
  readonly participants: ReadonlyArray<ProbableParticipant>;
}

export const callSpeakerIds = Effect.fn("ai.calls.speakerIds")(function* (
  calls: ReadonlyArray<VoicedCallSource>,
) {
  const db = yield* PrismaService;

  const summarised = Array.filter(calls, ({ summary }) => summary !== null);

  if (!Array.isNonEmptyReadonlyArray(summarised)) {
    return HashMap.empty<string, HashSet.HashSet<string>>();
  }

  const rows = yield* db.callTranscriptSegment.findMany({
    where: {
      OR: Array.map(summarised, (call) => ({
        callId: call.id,
        transcriptVersion: call.summaryVersion,
      })),
    },
    distinct: ["callId", "participantId"],
    select: { callId: true, participantId: true },
  });

  return Array.reduce(rows, HashMap.empty<string, HashSet.HashSet<string>>(), (speakers, row) =>
    HashMap.modifyAt(speakers, row.callId, (current) =>
      Option.some(
        HashSet.add(
          Option.getOrElse(current, () => HashSet.empty<string>()),
          row.participantId,
        ),
      ),
    ),
  );
});

export const citedVoiceSegments = Effect.fn("ai.calls.citedVoiceSegments")(function* (
  calls: ReadonlyArray<VoicedCallSource>,
) {
  const db = yield* PrismaService;

  const cited = Array.filterMap(calls, (call) =>
    pipe(
      Schema.decodeUnknownOption(CallSummarySchema)(call.summary),
      Option.filter(() =>
        Array.some(call.participants, ({ voiceResolution }) =>
          isProbableResolution(voiceResolution),
        ),
      ),
      Option.map((summary) => ({
        callId: call.id,
        transcriptVersion: call.summaryVersion,
        seq: { in: summaryCitedSeqs(summary) },
      })),
    ),
  );

  if (Array.isEmptyReadonlyArray(cited)) {
    return HashMap.empty<string, ReadonlyArray<SummarySegmentSpeaker>>();
  }

  const rows = yield* db.callTranscriptSegment.findMany({
    where: { OR: cited },
    select: { callId: true, seq: true, participantId: true },
  });

  return HashMap.fromIterable<string, ReadonlyArray<SummarySegmentSpeaker>>(
    Record.toEntries(Array.groupBy(rows, ({ callId }) => callId)),
  );
});
