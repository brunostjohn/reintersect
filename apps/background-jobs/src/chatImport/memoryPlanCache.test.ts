import type { SlackMemoryUnit } from "#chatImport/memoryPlan";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { RedisTestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS,
  CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
} from "#chatImport/constants";
import { planChatImportMemory } from "#chatImport/memoryPlan";
import { chatImportMemoryBatch, dropChatImportMemoryPlan } from "#chatImport/memoryPlanCache";

const IMPORT_ID = "chat-import-memory-plan-cache";
const HUMAN_ID = "plan-cache-person";
const CHANNELS = 11;
const DAYS = 100;
const PLANNED = CHANNELS * DAYS;
const STRADDLING = CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS - 40;
const LAST = PLANNED - 44;

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer);

const seedArchive = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.chatImportPerson.create({
    data: { id: HUMAN_ID, importId: IMPORT_ID, sourceUserId: "U_CACHE", displayName: "Cache" },
  });
  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ChatArchiveMessage" (
      "id", "organizationId", "importId", "provider", "teamId", "sourceChannelId",
      "sourceChannelName", "sourceMessageId", "kind", "authorId", "plainText", "createdAt"
    )
    SELECT 'cache_' || n, ${REINTERSECT_ORG_ID}, ${IMPORT_ID}, 'slack'::"ChatImportProvider",
      ${BRUNO_TEAM_ID}, 'C_' || slot.channel, 'c_' || slot.channel, n || '.000100',
      'message'::"ChatArchiveMessageKind", ${HUMAN_ID}, 'Synthetic message ' || n,
      timestamp '2026-01-01' + slot.day * interval '1 day' + slot.channel * interval '1 minute'
    FROM generate_series(0, ${PLANNED - 1}::int) AS n,
      LATERAL (SELECT n / ${DAYS}::int AS channel, n % ${DAYS}::int AS day) AS slot
  `);
});

const keysOf = (units: ReadonlyArray<SlackMemoryUnit>) => Array.map(units, ({ key }) => key);

const expectedKeys = (units: ReadonlyArray<SlackMemoryUnit>, from: number) =>
  keysOf(Array.take(Array.drop(units, from), CHAT_IMPORT_MEMORY_UNITS_PER_JOB));

const windowPrivacy = (units: ReadonlyArray<SlackMemoryUnit>) =>
  Array.dedupe(
    Array.map(units, (unit) => (unit.kind === "post" ? null : unit.window.privateSource)),
  );

describe("chatImportMemoryBatch", () => {
  it.effect(
    "plans once, then serves every later batch from the cached plan across chunk edges",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedArchive;

        const reference = yield* planChatImportMemory(IMPORT_ID);
        const queryRaw = vi.spyOn(db, "$queryRaw");
        const first = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: 0 });
        const straddling = yield* chatImportMemoryBatch({
          importId: IMPORT_ID,
          unitsDone: STRADDLING,
        });
        const last = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: LAST });
        const past = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: PLANNED });

        expect(queryRaw).toHaveBeenCalledOnce();
        expect(first).toMatchObject({
          capped: false,
          planned: PLANNED,
          posts: 0,
          windows: PLANNED,
        });
        expect(keysOf(first.units)).toEqual(expectedKeys(reference.units, 0));
        expect(keysOf(straddling.units)).toEqual(expectedKeys(reference.units, STRADDLING));
        expect(keysOf(last.units)).toEqual(expectedKeys(reference.units, LAST));
        expect(last.units).toHaveLength(PLANNED - LAST);
        expect(past.units).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect("reads the current channel privacy into every cached batch", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedArchive;

      const first = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: 0 });

      yield* db.chatImportChannel.createMany({
        data: Array.makeBy(CHANNELS, (channel) => ({
          importId: IMPORT_ID,
          sourceChannelId: `C_${channel}`,
          name: `c_${channel}`,
          isPrivate: false,
        })),
      });

      const queryRaw = vi.spyOn(db, "$queryRaw");
      const second = yield* chatImportMemoryBatch({
        importId: IMPORT_ID,
        unitsDone: CHAT_IMPORT_MEMORY_UNITS_PER_JOB,
      });

      expect(windowPrivacy(first.units)).toEqual([true]);
      expect(windowPrivacy(second.units)).toEqual([false]);
      expect(queryRaw).not.toHaveBeenCalled();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("plans again once the cached plan is dropped", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedArchive;

      const queryRaw = vi.spyOn(db, "$queryRaw");
      const first = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: 0 });

      yield* dropChatImportMemoryPlan(IMPORT_ID);

      const again = yield* chatImportMemoryBatch({ importId: IMPORT_ID, unitsDone: 0 });

      expect(queryRaw).toHaveBeenCalledTimes(2);
      expect(keysOf(again.units)).toEqual(keysOf(first.units));
    }).pipe(Effect.provide(testLayer)),
  );
});
