import type { ActivitySession } from "@reintersect/database";
import type { ThreadCandidate } from "./types.ts";
import { loadStoryReaderFacts, PrismaService, readerPassesStoryGate } from "@reintersect/database";
import { parseStoryGate, STORY_UNGATED_KEY, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, HashSet, Option, Order, pipe, Schema } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { cosineSimilarity } from "#stories/themes/match";
import {
  STORY_THREAD_LOOKBACK,
  STORY_THREAD_MAX_CANDIDATES,
  STORY_THREAD_MIN_COSINE,
  STORY_THREAD_SCORE_CHUNK,
} from "#stories/thread/contract";

export interface LoadThreadCandidatesOptions {
  readonly session: ActivitySession;
  readonly vector: ReadonlyArray<number>;
}

const byCosineThenKey = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ cosine }: ThreadCandidate) => cosine),
  Order.mapInput(Order.string, ({ sourceKey }: ThreadCandidate) => sourceKey),
);

interface ReadableGateKeysOptions {
  readonly session: ActivitySession;
  readonly gateKeys: ReadonlyArray<string>;
}

const readableGateKeys = Effect.fn("stories.thread.readableGateKeys")(function* ({
  session,
  gateKeys,
}: ReadableGateKeysOptions) {
  const gates = pipe(
    Array.dedupe(gateKeys),
    Array.filter((gateKey) => gateKey !== STORY_UNGATED_KEY),
    Array.filterMap((gateKey) =>
      Option.map(Schema.decodeUnknownOption(StoryGateSchema)(gateKey), (gate) => ({
        gateKey,
        parsed: parseStoryGate(gate),
      })),
    ),
  );

  const facts = yield* loadStoryReaderFacts({
    session,
    gates: Array.map(gates, ({ parsed }) => parsed),
  });

  if (!facts.active) return HashSet.empty<string>();

  return HashSet.fromIterable([
    STORY_UNGATED_KEY,
    ...Array.filterMap(gates, ({ gateKey, parsed }) =>
      Option.liftPredicate(gateKey, () => readerPassesStoryGate(parsed, facts)),
    ),
  ]);
});

interface ScoreChunkOptions {
  readonly organizationId: string;
  readonly sourceKeys: ReadonlyArray<string>;
  readonly vector: ReadonlyArray<number>;
}

const scoreChunk = Effect.fn("stories.thread.scoreChunk")(function* ({
  organizationId,
  sourceKeys,
  vector,
}: ScoreChunkOptions) {
  const db = yield* PrismaService;

  const units = yield* db.storyUnit.findMany({
    where: { organizationId, sourceKey: { in: [...sourceKeys] } },
    select: {
      sourceKey: true,
      kind: true,
      sourceId: true,
      roomKey: true,
      gateKey: true,
      startedAt: true,
      lastActivityAt: true,
      embedding: true,
    },
  });

  return Array.filterMap(units, ({ embedding, ...unit }) =>
    pipe(
      cosineSimilarity(vector, embedding),
      Option.filter((cosine) => cosine >= STORY_THREAD_MIN_COSINE),
      Option.map((cosine): ThreadCandidate => ({ ...unit, cosine })),
    ),
  );
});

export const loadThreadCandidates = Effect.fn("stories.thread.candidates")(function* ({
  session,
  vector,
}: LoadThreadCandidatesOptions) {
  const db = yield* PrismaService;
  const model = yield* storyEmbeddingModel;

  const nowMs = yield* Clock.currentTimeMillis;
  const units = yield* db.storyUnit.findMany({
    where: {
      organizationId: session.orgId,
      eligible: true,
      embeddingModel: model,
      lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_THREAD_LOOKBACK)) },
    },
    select: { sourceKey: true, gateKey: true },
  });
  const readable = yield* readableGateKeys({
    session,
    gateKeys: Array.map(units, ({ gateKey }) => gateKey),
  });
  const readableKeys = Array.filterMap(units, ({ sourceKey, gateKey }) =>
    Option.liftPredicate(sourceKey, () => HashSet.has(readable, gateKey)),
  );

  const scored = yield* Effect.forEach(
    Array.chunksOf(readableKeys, STORY_THREAD_SCORE_CHUNK),
    (sourceKeys) => scoreChunk({ organizationId: session.orgId, sourceKeys, vector }),
  );
  const candidates = pipe(
    Array.flatten(scored),
    Array.sort(byCosineThenKey),
    Array.take(STORY_THREAD_MAX_CANDIDATES),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.thread.units": units.length,
    "stories.thread.readable_units": readableKeys.length,
    "stories.thread.candidates": candidates.length,
  });

  return candidates;
});
