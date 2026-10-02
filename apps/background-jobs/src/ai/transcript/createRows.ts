import type { TranscriptTierRows } from "@reintersect/database/agentTranscript";
import { PrismaService } from "@reintersect/database";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { Array, Effect } from "effect";

const ROW_CHUNK_SIZE = 100;

export const createTranscriptRows = Effect.fn("ai.transcript.createRows")(function* ({
  segments,
  events,
  items,
  details,
}: TranscriptTierRows) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    Array.chunksOf(Array.map(segments, toPrismaSegmentCreate), ROW_CHUNK_SIZE),
    (chunk) =>
      db.memberAgentConversationAssistantSegment.createMany({ data: chunk, skipDuplicates: true }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.chunksOf(events, ROW_CHUNK_SIZE),
    (chunk) => db.memberAgentConversationEvent.createMany({ data: chunk, skipDuplicates: true }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.chunksOf(items, ROW_CHUNK_SIZE),
    (chunk) =>
      db.memberAgentConversationAssistantItem.createMany({ data: chunk, skipDuplicates: true }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.chunksOf(details, ROW_CHUNK_SIZE),
    (chunk) =>
      db.memberAgentConversationAssistantItemDetail.createMany({
        data: chunk,
        skipDuplicates: true,
      }),
    { discard: true },
  );
});
