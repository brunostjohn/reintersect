import type { TranscriptTierRows } from "@reintersect/database/agentTranscript";
import { PrismaService } from "@reintersect/database";
import { storedItemDetail } from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { Array, Effect } from "effect";

const ROW_CHUNK_SIZE = 100;

const OUTPUT_CHUNK_SIZE = 10;

export const createTranscriptRows = Effect.fn("ai.transcript.createRows")(function* ({
  segments,
  events,
  items,
  details,
}: TranscriptTierRows) {
  const db = yield* PrismaService;

  const stored = Array.map(details, storedItemDetail);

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
    Array.chunksOf(
      Array.map(stored, ({ detail }) => detail),
      ROW_CHUNK_SIZE,
    ),
    (chunk) =>
      db.memberAgentConversationAssistantItemDetail.createMany({
        data: chunk,
        skipDuplicates: true,
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.chunksOf(Array.getSomes(Array.map(stored, ({ output }) => output)), OUTPUT_CHUNK_SIZE),
    (chunk) =>
      db.memberAgentConversationAssistantItemOutput.createMany({
        data: chunk,
        skipDuplicates: true,
      }),
    { discard: true },
  );
});
