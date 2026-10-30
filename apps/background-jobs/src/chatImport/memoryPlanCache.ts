import type { SlackMemoryUnit } from "#chatImport/memoryPlan";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import {
  CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS,
  CHAT_IMPORT_MEMORY_PLAN_TTL,
  CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
} from "#chatImport/constants";
import { planChatImportMemory, SlackMemoryUnitSchema } from "#chatImport/memoryPlan";

const PLAN_CACHE_VERSION = "v2";

const PlanHeader = Schema.parseJson(
  Schema.Struct({
    capped: Schema.Boolean,
    planned: Schema.Number,
    posts: Schema.Number,
    windows: Schema.Number,
  }),
);

type PlanHeader = typeof PlanHeader.Type;

const PlanChunk = Schema.parseJson(Schema.Array(SlackMemoryUnitSchema));

const headerKey = (importId: string) => `chat-import:memory-plan:${PLAN_CACHE_VERSION}:${importId}`;

const chunkKey = (importId: string, chunk: number) => `${headerKey(importId)}:${chunk}`;

const chunkOf = (unit: number) => Math.floor(unit / CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS);

interface PlanSliceOptions {
  readonly importId: string;
  readonly from: number;
}

const readCachedSlice = Effect.fn("chatImport.memoryPlanCache.read")(function* ({
  importId,
  from,
}: PlanSliceOptions) {
  const redis = yield* RedisClientService;

  const header = yield* redis
    .get(headerKey(importId))
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(Effect.transposeMapOption(Schema.decode(PlanHeader))),
    );

  if (Option.isNone(header)) return Option.none();

  const until = Math.min(from + CHAT_IMPORT_MEMORY_UNITS_PER_JOB, header.value.planned);

  if (until <= from) return Option.some({ ...header.value, units: Array.empty<SlackMemoryUnit>() });

  const firstChunk = chunkOf(from);
  const chunks = yield* Effect.forEach(Array.range(firstChunk, chunkOf(until - 1)), (chunk) =>
    redis
      .get(chunkKey(importId, chunk))
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.flatMap(Effect.transposeMapOption(Schema.decode(PlanChunk))),
      ),
  );
  const offset = from - firstChunk * CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS;

  return Option.map(Option.all(chunks), (loaded) => ({
    ...header.value,
    units: Array.take(Array.drop(Array.flatten(loaded), offset), until - from),
  }));
});

interface StorePlanOptions {
  readonly importId: string;
  readonly header: PlanHeader;
  readonly units: ReadonlyArray<SlackMemoryUnit>;
}

const storePlan = Effect.fn("chatImport.memoryPlanCache.store")(function* ({
  importId,
  header,
  units,
}: StorePlanOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.forEach(
    Array.chunksOf(units, CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS),
    (chunk, index) =>
      Schema.encode(PlanChunk)(chunk).pipe(
        Effect.flatMap((json) =>
          redis.set(chunkKey(importId, index), json, { expire: CHAT_IMPORT_MEMORY_PLAN_TTL }),
        ),
      ),
    { discard: true },
  );
  yield* Schema.encode(PlanHeader)(header).pipe(
    Effect.flatMap((json) =>
      redis.set(headerKey(importId), json, { expire: CHAT_IMPORT_MEMORY_PLAN_TTL }),
    ),
  );
});

interface RefreshPrivacyOptions {
  readonly importId: string;
  readonly units: ReadonlyArray<SlackMemoryUnit>;
}

const withCurrentPrivacy = Effect.fn("chatImport.memoryPlanCache.privacy")(function* ({
  importId,
  units,
}: RefreshPrivacyOptions) {
  const db = yield* PrismaService;

  const channelIds = pipe(
    units,
    Array.filterMap((unit) =>
      unit.kind === "post" ? Option.none() : Option.some(unit.window.sourceChannelId),
    ),
    Array.dedupe,
  );
  const channels = yield* db.chatImportChannel.findMany({
    where: { importId, sourceChannelId: { in: channelIds } },
    select: { sourceChannelId: true, isPrivate: true },
  });
  const privacy = HashMap.fromIterable(
    Array.map(channels, ({ sourceChannelId, isPrivate }) => [sourceChannelId, isPrivate] as const),
  );

  return Array.map(
    units,
    (unit): SlackMemoryUnit =>
      unit.kind === "post"
        ? unit
        : {
            ...unit,
            window: {
              ...unit.window,
              privateSource: Option.getOrElse(
                HashMap.get(privacy, unit.window.sourceChannelId),
                () => true,
              ),
            },
          },
  );
});

const planAndStore = Effect.fn("chatImport.memoryPlanCache.plan")(function* ({
  importId,
  from,
}: PlanSliceOptions) {
  const plan = yield* planChatImportMemory(importId);
  const header = {
    capped: plan.capped,
    planned: plan.units.length,
    posts: plan.posts,
    windows: plan.windows,
  };

  yield* storePlan({ importId, header, units: plan.units }).pipe(
    Effect.catchTags({
      ParseError: (error) =>
        Effect.logWarning("Could not encode the chat import memory plan", { cause: error }),
      RedisError: (error) =>
        Effect.logWarning("Could not cache the chat import memory plan", { cause: error }),
    }),
  );

  return {
    ...header,
    units: Array.take(Array.drop(plan.units, from), CHAT_IMPORT_MEMORY_UNITS_PER_JOB),
  };
});

export interface ChatImportMemoryBatchOptions {
  readonly importId: string;
  readonly unitsDone: number;
}

export const chatImportMemoryBatch = Effect.fn("chatImport.memoryBatch")(function* ({
  importId,
  unitsDone,
}: ChatImportMemoryBatchOptions) {
  const cached = yield* readCachedSlice({ importId, from: unitsDone }).pipe(
    Effect.catchTags({
      ParseError: () => Effect.succeedNone,
      RedisError: (error) =>
        Effect.logWarning("Could not read the cached chat import memory plan", {
          cause: error,
        }).pipe(Effect.as(Option.none())),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.memory_plan_cached": Option.isSome(cached),
  });

  const batch = yield* Option.match(cached, {
    onNone: () => planAndStore({ importId, from: unitsDone }),
    onSome: Effect.succeed,
  });
  const units = yield* withCurrentPrivacy({ importId, units: batch.units });

  return { ...batch, units };
});

export const dropChatImportMemoryPlan = Effect.fn("chatImport.memoryPlanCache.drop")(function* (
  importId: string,
) {
  const redis = yield* RedisClientService;

  const header = yield* redis
    .get(headerKey(importId))
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(Effect.transposeMapOption(Schema.decode(PlanHeader))),
    );
  const chunks = Option.match(header, {
    onNone: () => Array.empty<number>(),
    onSome: ({ planned }) =>
      Array.makeBy(Math.ceil(planned / CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS), (chunk) => chunk),
  });

  yield* Effect.forEach(chunks, (chunk) => redis.delete(chunkKey(importId, chunk)), {
    discard: true,
  });
  yield* redis.delete(headerKey(importId));
});
