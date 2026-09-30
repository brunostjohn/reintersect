import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { timelineOrigin } from "#memory/callTurns";

export const loadPersistedTranscript = Effect.fn("call.transcript.snapshot")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      transcriptVersion: true,
      timelineOriginMs: true,
      startedAt: true,
      createdAt: true,
      degraded: true,
    },
  });
  const segmentCount = yield* db.callTranscriptSegment.count({
    where: { callId, transcriptVersion: call.transcriptVersion },
  });

  return {
    transcriptVersion: call.transcriptVersion,
    timelineOriginMs: timelineOrigin(call),
    segmentCount,
    degraded: call.degraded,
  };
});
