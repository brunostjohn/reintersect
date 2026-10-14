import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Record,
  Ref,
  Schema,
} from "effect";
import { type ExportObject, StructuringExportStorage } from "#services/structuringExportStorage";
import { EXPORT_ARCHIVE_AFTER } from "./limits.ts";
import { personKey, workspaceKey } from "./pseudonymise.ts";
import { runStructuringExport } from "./run.ts";
import {
  chatMessage,
  DAY_BEFORE,
  EXPORT_DAY,
  EXPORT_NOW_MS,
  EXPORT_SECRET,
  seedConversationLogs,
  seedExportFixtures,
  seedStructuringLogs,
} from "./testFixtures.ts";

const decoder = new TextDecoder();

const WORKSPACE = workspaceKey(EXPORT_SECRET, REINTERSECT_ORG_ID);

const NANOS_PER_MILLI = 1_000_000n;

const fixedClock = (nowMs: number): Clock.Clock => ({
  [Clock.ClockTypeId]: Clock.ClockTypeId,
  unsafeCurrentTimeMillis: () => nowMs,
  unsafeCurrentTimeNanos: () => BigInt(nowMs) * NANOS_PER_MILLI,
  currentTimeMillis: Effect.succeed(nowMs),
  currentTimeNanos: Effect.succeed(BigInt(nowMs) * NANOS_PER_MILLI),
  sleep: () => Effect.void,
});

const memoryStorage = Effect.gen(function* () {
  const objects = yield* Ref.make(new Map<string, Uint8Array>());
  const puts = yield* Ref.make(0);

  const operations = {
    head: (key: string) =>
      Effect.map(Ref.get(objects), (stored) =>
        Option.map(Option.fromNullable(stored.get(key)), (body) => ({ bytes: body.byteLength })),
      ),
    put: ({ key, body }: ExportObject) =>
      Ref.update(objects, (stored) => new Map([...stored, [key, body]])).pipe(
        Effect.zipRight(Ref.update(puts, (count) => count + 1)),
      ),
  };

  return {
    storage: new StructuringExportStorage({ enabled: true, ...operations }),
    disabled: new StructuringExportStorage({ enabled: false, ...operations }),
    objects: Ref.get(objects),
    puts: Ref.get(puts),
  };
});

const configWith = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(
      new Map<string, string>([["STRUCTURING_EXPORT_HMAC_SECRET", EXPORT_SECRET], ...entries]),
    ),
  );

interface RunAtOptions {
  readonly nowMs: number;
  readonly storage: StructuringExportStorage;
  readonly config?: ReadonlyArray<readonly [string, string]>;
}

const runAt = ({ nowMs, storage, config = [] }: RunAtOptions) =>
  runStructuringExport.pipe(
    Effect.provideService(StructuringExportStorage, storage),
    configWith(config),
    Effect.withClock(fixedClock(nowMs)),
  );

const ExportLineSchema = Schema.parseJson(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const lines = (body: Uint8Array) =>
  Array.map(
    Array.filter(decoder.decode(gunzipSync(body)).split("\n"), (line) => line !== ""),
    (line) => Schema.decodeUnknownSync(ExportLineSchema)(line),
  );

const RUN_IN_KEY = /\/run=([^/]+)\//u;

const feedRows = (objects: ReadonlyMap<string, Uint8Array>, feed: string) =>
  Array.flatMap(
    Array.filter(
      Array.fromIterable(objects.entries()),
      ([key]) => key.startsWith(`v1/${feed}/ws=${WORKSPACE}/run=`) && key.endsWith(".jsonl.gz"),
    ),
    ([key, body]) =>
      Array.map(lines(body), (row) => Record.set(row, "run", RUN_IN_KEY.exec(key)?.[1] ?? "")),
  );

const FIXTURE_DAYS = [EXPORT_DAY, DAY_BEFORE.toISOString().slice(0, 10)];

const fixtureDayText = (objects: ReadonlyMap<string, Uint8Array>) =>
  JSON.stringify(
    Array.filter(
      Array.flatMap(
        Array.filter(
          Array.fromIterable(objects.entries()),
          ([key]) => key.includes(`/ws=${WORKSPACE}/`) && key.endsWith(".jsonl.gz"),
        ),
        ([, body]) => lines(body),
      ),
      ({ window }) =>
        Predicate.isString(window) && Array.some(FIXTURE_DAYS, (day) => window.endsWith(day)),
    ),
  );

describe("runStructuringExport", () => {
  it.effect("backfills every feed once, then appends nothing on a rerun", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const fixtures = yield* seedExportFixtures;
      const memory = yield* memoryStorage;

      yield* seedStructuringLogs(fixtures);

      const { live } = yield* seedConversationLogs;
      const first = yield* runAt({ nowMs: EXPORT_NOW_MS, storage: memory.storage });
      const putsAfterFirst = yield* memory.puts;
      const second = yield* runAt({ nowMs: EXPORT_NOW_MS, storage: memory.storage });
      const objects = yield* memory.objects;
      const messages = feedRows(objects, "messages");

      expect(first).toMatchObject({ _tag: "Exported" });
      expect(second).toMatchObject({ _tag: "Exported" });
      expect(yield* memory.puts).toBe(putsAfterFirst);
      expect(Array.map(messages, ({ id }) => id)).toEqual(
        expect.arrayContaining([fixtures.native, fixtures.slackCircle, fixtures.dayBefore]),
      );
      expect(Array.map(messages, ({ id }) => id)).not.toContain(fixtures.tombstoned);
      expect(Array.findFirst(messages, ({ id }) => id === fixtures.native)).toEqual(
        Option.some(
          expect.objectContaining({
            authorId: personKey({
              secret: EXPORT_SECRET,
              organizationId: REINTERSECT_ORG_ID,
              id: BRUNO_MEMBER_ID,
            }),
            text: expect.stringMatching(/^Person \d+, can Person \d+ ship it\? Mail \[email\]$/u),
          }),
        ),
      );
      expect(
        Array.some(
          Array.fromIterable(objects.keys()),
          (key) =>
            key.startsWith(`v1/messages/ws=${WORKSPACE}/run=`) && key.endsWith("/manifest.json"),
        ),
      ).toBe(true);
      expect(Array.map(feedRows(objects, "deletions"), ({ entityId }) => entityId)).toContain(
        fixtures.tombstoned,
      );
      expect(Array.map(feedRows(objects, "placement-inputs"), ({ id }) => id)).toContain(
        "snapshot-native",
      );
      expect(yield* db.placementInputSnapshot.count({})).toBe(0);
      expect(yield* db.cardTaskLog.count({ where: { postId: live, archiveKey: null } })).toBe(0);
      expect(
        yield* db.structuringExportCursor.findUnique({
          where: { organizationId_feed: { organizationId: REINTERSECT_ORG_ID, feed: "messages" } },
        }),
      ).not.toBeNull();
      expect(
        yield* db.structuringTombstone.count({
          where: { organizationId: REINTERSECT_ORG_ID, exportedAt: null },
        }),
      ).toBe(0);

      const exported = fixtureDayText(objects);

      expect(exported).toContain(fixtures.native);

      for (const leaked of [BRUNO_MEMBER_ID, FABIA_MEMBER_ID, "Bruno", "Fabia", "@example.com"]) {
        expect(exported).not.toContain(leaked);
      }
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("appends only the rows that arrived since the last run, under a new run", () =>
    Effect.gen(function* () {
      const memory = yield* memoryStorage;
      const later = EXPORT_NOW_MS + Duration.toMillis(Duration.minutes(15));
      const arrived = createId();

      yield* seedExportFixtures;

      const first = yield* runAt({ nowMs: EXPORT_NOW_MS, storage: memory.storage });

      yield* chatMessage({
        id: arrived,
        teamId: ALL_HANDS_TEAM_ID,
        text: "Shipping today",
        createdAt: new Date(EXPORT_NOW_MS - Duration.toMillis(Duration.minutes(20))),
      });

      const second = yield* runAt({ nowMs: later, storage: memory.storage });
      const objects = yield* memory.objects;
      const idsOf = (result: typeof first) =>
        Array.map(
          Array.filter(feedRows(objects, "messages"), ({ run }) =>
            result._tag === "Exported" ? run === result.run : false,
          ),
          ({ id }) => id,
        );

      expect(idsOf(first)).not.toContain(arrived);
      expect(idsOf(second)).toContain(arrived);
      expect(Array.intersection(idsOf(first), idsOf(second))).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("drops heavy model payloads once exported rows are older than the archive age", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const memory = yield* memoryStorage;
      const { live } = yield* seedConversationLogs;
      const archivedAt = EXPORT_NOW_MS + Duration.toMillis(EXPORT_ARCHIVE_AFTER);

      yield* runAt({ nowMs: EXPORT_NOW_MS, storage: memory.storage });

      const exported = yield* db.cardTaskLog.findFirstOrThrow({
        where: { postId: live },
        select: { id: true, archiveKey: true, archivedAt: true, input: true },
      });

      yield* runAt({ nowMs: archivedAt, storage: memory.storage });

      expect(exported.archiveKey).toMatch(new RegExp(`^v1/card-tasks/ws=${WORKSPACE}/run=`, "u"));
      expect(exported.archivedAt).toBeNull();
      expect((yield* memory.objects).has(exported.archiveKey ?? "")).toBe(true);
      expect(
        yield* db.cardTaskLog.findUniqueOrThrow({
          where: { id: exported.id },
          select: { input: true, output: true, archiveKey: true, archivedAt: true },
        }),
      ).toEqual({
        input: null,
        output: null,
        archiveKey: exported.archiveKey,
        archivedAt: new Date(archivedAt),
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("exports only deletions for a workspace that opted out", () =>
    Effect.gen(function* () {
      const memory = yield* memoryStorage;

      yield* seedExportFixtures;
      yield* runAt({
        nowMs: EXPORT_NOW_MS,
        storage: memory.storage,
        config: [["STRUCTURING_EXPORT_ORG_OPT_OUTS", REINTERSECT_ORG_ID]],
      });

      const keys = Array.filter(Array.fromIterable((yield* memory.objects).keys()), (key) =>
        key.includes(`/ws=${WORKSPACE}/`),
      );

      expect(keys.length).toBeGreaterThan(0);
      expect(Array.every(keys, (key) => key.startsWith("v1/deletions/"))).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("logs and exits cleanly when the export bucket is not configured", () =>
    Effect.gen(function* () {
      const memory = yield* memoryStorage;

      const result = yield* runAt({ nowMs: EXPORT_NOW_MS, storage: memory.disabled });

      expect(result).toEqual({ _tag: "NotConfigured", missing: "storage" });
      expect(yield* memory.puts).toBe(0);
    }).pipe(Effect.provide(Layer.succeed(PrismaService, {} as never))),
  );

  it.effect("logs and exits cleanly without a pseudonymisation secret", () =>
    Effect.gen(function* () {
      const memory = yield* memoryStorage;

      const result = yield* runStructuringExport.pipe(
        Effect.provideService(StructuringExportStorage, memory.storage),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      );

      expect(result).toEqual({ _tag: "NotConfigured", missing: "hmac_secret" });
      expect(yield* memory.puts).toBe(0);
    }).pipe(Effect.provide(Layer.succeed(PrismaService, {} as never))),
  );
});
