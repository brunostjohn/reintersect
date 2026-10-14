import type { DmMessageRow } from "#dmExtras/load";
import type { DmPair } from "#dmExtras/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Either, Option, Schema } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { DM_PAIR_MEMORY_JOB } from "#dmExtras/constants";
import { DM_MESSAGE_SELECT, pairWhere } from "#dmExtras/load";
import { openPair } from "#dmExtras/pair";
import { tryRedis } from "#lib/notifications/redis";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { runMemoryExtraction } from "#memory/runExtraction";
import { buildPairMemorySource, pairCircleScope, pairScopeOf } from "./source.ts";

const PAIR_MEMORY_BATCH = 120;

const PAIR_MEMORY_BATCHES_PER_RUN = 3;

const CURSOR_TTL = Duration.days(90);

const CursorSchema = Schema.parseJson(Schema.Struct({ atMs: Schema.Number, id: Schema.String }));

type PairCursor = typeof CursorSchema.Type;

const cursorKey = (pairKey: string) => `reintersect::dm-extras::pair-memory-cursor::{${pairKey}}`;

const readCursor = Effect.fn("dmExtras.memory.readCursor")(function* (pairKey: string) {
  const stored = yield* tryRedis(async (redis) => redis.get(cursorKey(pairKey)));

  return Option.flatMap(Option.fromNullable(stored), Schema.decodeUnknownOption(CursorSchema));
});

interface WriteCursorOptions {
  readonly pairKey: string;
  readonly through: DmMessageRow;
}

const writeCursor = Effect.fn("dmExtras.memory.writeCursor")(function* ({
  pairKey,
  through,
}: WriteCursorOptions) {
  yield* tryRedis(async (redis) =>
    redis.set(
      cursorKey(pairKey),
      JSON.stringify({ atMs: through.createdAt.getTime(), id: through.id } satisfies PairCursor),
      "PX",
      Duration.toMillis(CURSOR_TTL),
    ),
  );
});

const afterCursor = (cursor: Option.Option<PairCursor>) =>
  Option.match(cursor, {
    onNone: () => ({}),
    onSome: ({ atMs, id }) => ({
      AND: [
        {
          OR: [
            { createdAt: { gt: new Date(atMs) } },
            { createdAt: new Date(atMs), id: { gt: id } },
          ],
        },
      ],
    }),
  });

interface ExtractBatchOptions {
  readonly pair: DmPair;
  readonly nowMs: number;
}

const extractBatch = Effect.fn("dmExtras.memory.extractBatch")(function* ({
  pair,
  nowMs,
}: ExtractBatchOptions) {
  const db = yield* PrismaService;

  const cursor = yield* readCursor(pair.pairKey);
  const rows = yield* db.memberChatMessage.findMany({
    where: { kind: "message", ...pairWhere(pair), ...afterCursor(cursor) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: PAIR_MEMORY_BATCH + 1,
    select: DM_MESSAGE_SELECT,
  });
  const batch = Array.take(rows, PAIR_MEMORY_BATCH);

  if (!Array.isNonEmptyReadonlyArray(batch)) return { added: 0, more: false };

  const built = yield* buildPairMemorySource({
    pair,
    rows: batch,
    currentDate: new Date(nowMs).toISOString().slice(0, 10),
  });
  const through = built.truncated
    ? Option.getOrElse(
        Array.findLast(batch, ({ id }) => Array.contains(built.messageIds, id)),
        () => Array.lastNonEmpty(batch),
      )
    : Array.lastNonEmpty(batch);
  const extracted = yield* runMemoryExtraction({
    advanceCursor: writeCursor({ pairKey: pair.pairKey, through }),
    analytics: {
      codingConversation: false,
      insertId: `memory-extracted-dm-${pair.pairKey}-${through.id}`,
      sourceKind: "directMessage",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger: "direct_message",
      windowTruncated: built.truncated,
    },
    now: new Date(nowMs),
    organizationId: pair.organizationId,
    owner: Option.none(),
    rescope: { from: pairCircleScope(pair), to: pairScopeOf(pair) },
    scopeKinds: ["circle"],
    source: built.source,
  }).pipe(withAiPrivacyWhen(true));

  return { added: extracted.added, more: built.truncated || rows.length > PAIR_MEMORY_BATCH };
});

export type PairMemoryResult =
  | { readonly _tag: "Skipped"; readonly reason: string }
  | { readonly _tag: "Extracted"; readonly added: number };

const skipped = (reason: string): PairMemoryResult => ({ _tag: "Skipped", reason });

const extractPair = (pair: DmPair, nowMs: number) =>
  Effect.iterate(
    { added: 0, more: true, batches: 0 },
    {
      while: ({ more, batches }) => more && batches < PAIR_MEMORY_BATCHES_PER_RUN,
      body: (state) =>
        Effect.map(extractBatch({ pair, nowMs }), ({ added, more }) => ({
          added: state.added + added,
          more,
          batches: state.batches + 1,
        })),
    },
  ).pipe(Effect.map(({ added }): PairMemoryResult => ({ _tag: "Extracted", added })));

export const runPairMemory = Effect.fn("dmExtras.memory.run")(function* (pairKey: string) {
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openPair(pairKey);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const pair = opened.right;
  const enabled = yield* memoryEnabled({ organizationId: pair.organizationId });

  if (!enabled) {
    yield* logMemoryOff({ job: DM_PAIR_MEMORY_JOB, organizationId: pair.organizationId });

    return skipped("memory_off");
  }

  return yield* withMemoryExtractionLock({
    key: `${DM_PAIR_MEMORY_JOB}:${pairKey}`,
    onBusy: Effect.succeed(skipped("busy")),
    run: extractPair(pair, nowMs),
  });
});
