import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import {
  DM_PAIR_RESTART_BUDGET,
  restartStalledCircleCreation,
  restartStalledDmPairs,
  restartStalledExtras,
  restartStalledFileChains,
  restartStalledMessageParts,
  restartStalledProbes,
  retryOwedFollowUps,
} from "#chatImport/sweepRestarts";
import { sweepTick } from "#chatImport/sweepTick";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
);

const liveSchedulerLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(ChatImportSchedulerLive, BackgroundJobsTestLayer),
);

interface SeedImportOptions {
  readonly id: string;
  readonly updatedAt: Date;
  readonly status?: ChatImportRow["status"];
  readonly circlesStatus?: ChatImportTrackStatus;
  readonly probeStatus?: ChatImportTrackStatus;
  readonly messagesStatus?: ChatImportTrackStatus;
  readonly extrasStatus?: ChatImportTrackStatus;
  readonly filesStatus?: ChatImportTrackStatus;
  readonly filesNextRunAt?: Date;
  readonly circlesConfirmedAt?: Date;
  readonly optionsConfirmedAt?: Date;
  readonly followUpsScheduledAt?: Date;
}

const seedImport = Effect.fn("test.seedRestartImport")(function* (options: SeedImportOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      ...options,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
    },
  });
});

const seedImportedPart = Effect.fn("test.seedImportedPart")(function* (importId: string) {
  const db = yield* PrismaService;

  yield* db.chatImportExportPart.create({
    data: {
      importId,
      objectKey: `parts/${importId}.zip`,
      fileName: `${importId}.zip`,
      sizeBytes: 1,
      status: "imported",
    },
  });
});

interface DirectMessageOptions {
  readonly importId: string;
  readonly from: string;
  readonly to: string;
  readonly materializedAt?: Date;
}

const directMessage = ({ importId, from, to, materializedAt }: DirectMessageOptions) => ({
  id: `sdm-${importId}-${from}-${to}`,
  importId,
  sourceDmId: `D-${from}-${to}`,
  fromSourceUserId: from,
  toSourceUserId: to,
  sourceMessageId: "1.1",
  plainText: "Hello",
  reactions: [],
  createdAt: minutesAgo(600),
  importedAt: minutesAgo(120),
  materializedAt,
});

const seedPeople = Effect.fn("test.seedDmPeople")(function* (
  importId: string,
  people: ReadonlyArray<readonly [string, string | null]>,
) {
  const db = yield* PrismaService;

  yield* db.chatImportPerson.createMany({
    data: Array.map(people, ([sourceUserId, matchedMemberId]) => ({
      importId,
      sourceUserId,
      displayName: sourceUserId,
      matchedMemberId,
    })),
  });
});

describe("Slack import sweep restarts", () => {
  it.effect("restarts circle creation that stopped making progress", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({
        id: "circles-stalled",
        circlesStatus: "running",
        updatedAt: minutesAgo(31),
      });
      yield* seedImport({ id: "circles-busy", circlesStatus: "queued", updatedAt: minutesAgo(5) });
      yield* seedImport({
        id: "circles-done",
        circlesStatus: "completed",
        updatedAt: minutesAgo(90),
      });

      expect(yield* restartStalledCircleCreation(TICK)).toBe(1);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "createCircles", importId: "circles-stalled", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts lost file chains oldest first and claims them against a rerun", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      const lost = ["files-lost", "files-never-ran", "files-drained"];

      yield* seedImport({
        id: "files-drained",
        filesStatus: "running",
        filesNextRunAt: minutesAgo(40),
        updatedAt: minutesAgo(40),
      });
      yield* seedImport({
        id: "files-lost",
        filesStatus: "running",
        filesNextRunAt: minutesAgo(31),
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({
        id: "files-never-ran",
        filesStatus: "running",
        updatedAt: minutesAgo(60),
      });
      yield* seedImport({
        id: "files-waiting",
        filesStatus: "running",
        filesNextRunAt: minutesAgo(5),
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({ id: "files-starting", filesStatus: "running", updatedAt: minutesAgo(5) });
      yield* seedImport({
        id: "files-cancelled",
        status: "cancelled",
        filesStatus: "running",
        filesNextRunAt: minutesAgo(90),
        updatedAt: minutesAgo(90),
      });

      expect(yield* restartStalledFileChains(TICK)).toBe(3);
      expect(yield* Ref.get(recorder)).toEqual(
        Array.map(lost, (importId) => ({ job: "files", importId, seq: NOW, delayMs: 0 })),
      );

      const claimed = yield* db.chatImport.findMany({
        where: { id: { in: lost } },
        select: { filesNextRunAt: true },
      });

      expect(Array.map(claimed, ({ filesNextRunAt }) => filesNextRunAt)).toEqual(
        Array.replicate(new Date(NOW), lost.length),
      );
      expect(yield* restartStalledFileChains(sweepTick(NOW + 20 * 60_000))).toBe(0);
      expect(yield* Ref.get(recorder)).toHaveLength(lost.length);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts an extras chain that stopped making progress", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({
        id: "extras-running",
        extrasStatus: "running",
        updatedAt: minutesAgo(45),
      });
      yield* seedImport({ id: "extras-queued", extrasStatus: "queued", updatedAt: minutesAgo(60) });
      yield* seedImport({ id: "extras-busy", extrasStatus: "running", updatedAt: minutesAgo(5) });
      yield* seedImport({
        id: "extras-done",
        extrasStatus: "completed",
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({
        id: "extras-failed-import",
        status: "failed",
        extrasStatus: "running",
        updatedAt: minutesAgo(90),
      });

      expect(yield* restartStalledExtras(TICK)).toBe(2);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "extras", importId: "extras-queued", restartKey: TICK.restartKey },
        { job: "extras", importId: "extras-running", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves an extras chain alone while it waits for the confirmed circles", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* Effect.forEach(
        [
          ["extras-circles-queued", "queued"],
          ["extras-circles-running", "running"],
          ["extras-circles-done", "completed"],
        ] as const,
        ([id, circlesStatus]) =>
          seedImport({
            id,
            extrasStatus: "queued",
            circlesStatus,
            circlesConfirmedAt: minutesAgo(90),
            updatedAt: minutesAgo(60),
          }),
        { discard: true },
      );

      expect(yield* restartStalledExtras(TICK)).toBe(1);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "extras", importId: "extras-circles-done", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-drives stalled export parts of imports ready for messages, oldest first", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      const ready = {
        circlesStatus: "completed",
        extrasStatus: "completed",
        circlesConfirmedAt: minutesAgo(600),
        optionsConfirmedAt: minutesAgo(600),
        updatedAt: minutesAgo(5),
      } as const;
      const parts = [
        ["ready", "part-inspected", "inspected", 45],
        ["ready", "part-importing", "importing", 60],
        ["ready", "part-fresh", "inspected", 5],
        ["ready", "part-imported", "imported", 90],
        ["awaiting-circles", "part-awaiting-circles", "inspected", 90],
        ["awaiting-extras", "part-awaiting-extras", "inspected", 90],
        ["unconfirmed", "part-unconfirmed", "inspected", 90],
        ["failed", "part-failed-import", "inspected", 90],
      ] as const;

      yield* seedImport({ id: "ready", ...ready });
      yield* seedImport({ id: "awaiting-circles", ...ready, circlesStatus: "running" });
      yield* seedImport({ id: "awaiting-extras", ...ready, extrasStatus: "running" });
      yield* seedImport({
        id: "unconfirmed",
        circlesStatus: "completed",
        circlesConfirmedAt: minutesAgo(600),
        updatedAt: minutesAgo(5),
      });
      yield* seedImport({ id: "failed", ...ready, status: "failed" });
      yield* db.chatImportExportPart.createMany({
        data: Array.map(parts, ([importId, id, status, minutes]) => ({
          id,
          importId,
          objectKey: `parts/${id}.zip`,
          fileName: `${id}.zip`,
          sizeBytes: 1,
          status,
          updatedAt: minutesAgo(minutes),
        })),
      });

      expect(yield* restartStalledMessageParts(TICK)).toBe(2);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "messages", partId: "part-importing", restartKey: TICK.restartKey },
        { job: "messages", partId: "part-inspected", restartKey: TICK.restartKey },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys extras restarts by the hour apart from the chain's own continuations", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const nextHour = sweepTick(NOW + 60 * 60_000);

      yield* seedImport({
        id: "extras-running",
        extrasStatus: "running",
        updatedAt: minutesAgo(45),
      });
      yield* restartStalledExtras(TICK);
      yield* restartStalledExtras(sweepTick(NOW + 20 * 60_000));
      yield* restartStalledExtras(nextHour);

      const keys = Array.map(yield* jobs.getScheduledJobs, ({ idempotencyKey }) => idempotencyKey);

      expect(keys).toEqual([
        `extras-running-${TICK.restartKey}`,
        `extras-running-${TICK.restartKey}`,
        `extras-running-${nextHour.restartKey}`,
      ]);
    }).pipe(Effect.provide(liveSchedulerLayer)),
  );

  it.effect("restarts an open activity probe and closes one the circles made moot", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({ id: "probe-stalled", probeStatus: "running", updatedAt: minutesAgo(31) });
      yield* seedImport({ id: "probe-busy", probeStatus: "running", updatedAt: minutesAgo(5) });
      yield* seedImport({
        id: "probe-moot",
        probeStatus: "queued",
        circlesConfirmedAt: minutesAgo(40),
        updatedAt: minutesAgo(40),
      });

      const probes = yield* restartStalledProbes(TICK);
      const moot = yield* db.chatImport.findUniqueOrThrow({ where: { id: "probe-moot" } });

      expect(probes).toEqual({ restarted: 1, closed: 1 });
      expect(moot.probeStatus).toBe("completed");
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "probe", importId: "probe-stalled", continuation: TICK.hourBucket },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("restarts matched DM pairs once the import stops materializing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({
        id: "dms",
        followUpsScheduledAt: minutesAgo(90),
        updatedAt: minutesAgo(5),
      });
      yield* seedPeople("dms", [
        ["U2", AUSTIN_MEMBER_ID],
        ["U1", BRUNO_MEMBER_ID],
        ["U3", null],
        ["U4", FABIA_MEMBER_ID],
        ["U5", BRUNO_MEMBER_ID],
      ]);
      yield* db.chatImportDirectMessage.createMany({
        data: [
          directMessage({ importId: "dms", from: "U2", to: "U1" }),
          directMessage({ importId: "dms", from: "U1", to: "U3" }),
          directMessage({ importId: "dms", from: "U1", to: "U5" }),
          directMessage({ importId: "dms", from: "U4", to: "U1", materializedAt: minutesAgo(60) }),
        ],
      });

      expect(yield* restartStalledDmPairs(TICK)).toBe(1);
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "materializeDmPair",
          importId: "dms",
          fromSourceUserId: "U1",
          toSourceUserId: "U2",
          restartKey: TICK.restartKey,
        },
      ]);

      yield* db.chatImportDirectMessage.update({
        where: { id: "sdm-dms-U4-U1" },
        data: { materializedAt: minutesAgo(10) },
      });
      yield* Ref.set(recorder, []);

      expect(yield* restartStalledDmPairs(TICK)).toBe(0);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("caps DM pair restarts at the per-sweep budget", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      const partners = Array.makeBy(
        DM_PAIR_RESTART_BUDGET + 5,
        (index) => `U${String(index + 1).padStart(3, "0")}`,
      );

      yield* seedImport({
        id: "dms",
        followUpsScheduledAt: minutesAgo(90),
        updatedAt: minutesAgo(5),
      });
      yield* seedPeople("dms", [
        ["U000", BRUNO_MEMBER_ID],
        ...Array.map(partners, (id) => [id, AUSTIN_MEMBER_ID] as const),
      ]);
      yield* db.chatImportDirectMessage.createMany({
        data: Array.map(partners, (id) => directMessage({ importId: "dms", from: id, to: "U000" })),
      });

      const restarted = yield* restartStalledDmPairs(TICK);
      const calls = yield* Ref.get(recorder);

      expect(restarted).toBe(DM_PAIR_RESTART_BUDGET);
      expect(calls).toHaveLength(DM_PAIR_RESTART_BUDGET);
      expect(calls[0]).toMatchObject({ fromSourceUserId: "U000", toSourceUserId: "U001" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries the follow-ups an import still owes after its messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({ id: "owed", messagesStatus: "completed", updatedAt: minutesAgo(45) });
      yield* seedImport({ id: "stuck", messagesStatus: "running", updatedAt: minutesAgo(45) });
      yield* seedImport({ id: "fresh", messagesStatus: "completed", updatedAt: minutesAgo(5) });
      yield* Effect.forEach(["owed", "stuck", "fresh"], seedImportedPart, { discard: true });

      expect(yield* retryOwedFollowUps(TICK)).toBe(2);

      const imports = yield* db.chatImport.findMany({
        where: { id: { in: ["owed", "stuck", "fresh"] } },
        orderBy: { id: "asc" },
        select: { id: true, messagesStatus: true, followUpsScheduledAt: true },
      });
      const scheduled = Array.filterMap(yield* Ref.get(recorder), (call) =>
        call.job === "indexArchive" ? Option.some(call.importId) : Option.none(),
      );

      expect(
        Array.map(imports, ({ id, messagesStatus, followUpsScheduledAt }) => ({
          id,
          messagesStatus,
          scheduled: followUpsScheduledAt !== null,
        })),
      ).toEqual([
        { id: "fresh", messagesStatus: "completed", scheduled: false },
        { id: "owed", messagesStatus: "completed", scheduled: true },
        { id: "stuck", messagesStatus: "completed", scheduled: true },
      ]);
      expect(scheduled).toEqual(["owed", "stuck"]);
    }).pipe(Effect.provide(testLayer)),
  );
});
