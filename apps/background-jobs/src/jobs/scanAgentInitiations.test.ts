import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Effect, Layer, Option, TestClock } from "effect";
import { InitiationScheduling } from "#memory/initiations/scheduling";
import { ScanAgentInitiations } from "./scanAgentInitiations";

const ORGANIZATION_ID = "organization-1";

const MEMBER_ID = "member-1";

const NOW = new Date("2026-09-17T15:00:00.000Z");

const COMMITMENT = {
  dueAt: new Date("2026-09-17T23:00:00.000Z"),
  id: "commitment-today",
  memberId: MEMBER_ID,
};

const state = {
  commitments: [COMMITMENT] as ReadonlyArray<Record<string, unknown>>,
  initiationsEnabled: true,
  pending: [] as ReadonlyArray<Record<string, unknown>>,
};

const store = {
  created: [] as Array<Record<string, unknown>>,
  deleted: [] as Array<Record<string, unknown>>,
  opened: [] as Array<string>,
};

const reset = (overrides: Partial<typeof state> = {}) =>
  Effect.sync(() => {
    state.commitments = [COMMITMENT];
    state.initiationsEnabled = true;
    state.pending = [];
    Object.assign(state, overrides);
    store.created = [];
    store.deleted = [];
    store.opened = [];
  });

const PrismaTestLayer = Layer.succeed(PrismaService, {
  agentMemory: {
    findMany: (request: {
      readonly distinct?: ReadonlyArray<string>;
      readonly where: { readonly kind?: string };
    }) => {
      if (request.distinct?.[0] === "organizationId") {
        return Effect.succeed([{ organizationId: ORGANIZATION_ID }]);
      }

      return Effect.succeed(request.where.kind === "commitment" ? state.commitments : []);
    },
  },
  member: {
    findMany: () =>
      Effect.succeed([
        {
          agentInitiationsEnabled: state.initiationsEnabled,
          id: MEMBER_ID,
          timeZone: "America/Los_Angeles",
        },
      ]),
  },
  memberAgentInitiation: {
    createMany: ({ data }: { readonly data: ReadonlyArray<Record<string, unknown>> }) =>
      Effect.sync(() => {
        const fresh = data.filter(
          (row) =>
            !store.created.some(
              (existing) =>
                existing.memberId === row.memberId && existing.dayLocal === row.dayLocal,
            ),
        );
        store.created.push(...fresh);

        return { count: fresh.length };
      }),
    deleteMany: (request: Record<string, unknown>) =>
      Effect.sync(() => {
        store.deleted.push(request);

        return { count: 0 };
      }),
    findMany: () => Effect.succeed(state.pending),
  },
} as never);

const SchedulingTestLayer = Layer.succeed(InitiationScheduling, {
  scheduleInitiationOpen: ({ initiationId }: { readonly initiationId: string }) =>
    Effect.sync(() => {
      store.opened.push(initiationId);
      state.pending = state.pending.filter(({ id }) => id !== initiationId);
    }),
} as never);

const testLayer = Layer.mergeAll(
  PrismaTestLayer,
  SchedulingTestLayer,
  Layer.succeed(PosthogService, {} as never),
);

const runScan = (at: Date = NOW, forceAllHours = false) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(at.getTime());
    yield* ScanAgentInitiations.run({ forceAllHours }, Option.none());
  });

const pendingRow = (id: string, dayLocal: string) => ({
  id,
  dayLocal,
  memberId: MEMBER_ID,
  member: { timeZone: "America/Los_Angeles" },
});

describe("ScanAgentInitiations", () => {
  it.effect("files the day's candidate and enqueues the pending row", () =>
    Effect.gen(function* () {
      yield* reset({ pending: [pendingRow("initiation-today", "2026-09-17")] });

      yield* runScan();

      expect(store.created).toStrictEqual([
        {
          organizationId: ORGANIZATION_ID,
          memberId: MEMBER_ID,
          dayLocal: "2026-09-17",
          trigger: "commitment_due",
          status: "pending",
          memoryIds: ["commitment-today"],
        },
      ]);
      expect(store.deleted[0]).toMatchObject({
        where: {
          status: "pending",
          trigger: "work_fact_conflict",
          OR: [{ dayLocal: "2026-09-17", memberId: MEMBER_ID }],
        },
      });
      expect(store.opened).toStrictEqual(["initiation-today"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens one row per member from an earlier pass and leaves a future day alone", () =>
    Effect.gen(function* () {
      yield* reset({
        commitments: [],
        pending: [
          pendingRow("initiation-stale", "2026-09-16"),
          pendingRow("initiation-today", "2026-09-17"),
          pendingRow("initiation-tomorrow", "2026-09-18"),
        ],
      });

      yield* runScan();

      expect(store.created).toStrictEqual([]);
      expect(store.opened).toStrictEqual(["initiation-today"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("files nothing for a member who turned initiations off", () =>
    Effect.gen(function* () {
      yield* reset({ initiationsEnabled: false });

      yield* runScan();

      expect(store.created).toStrictEqual([]);
      expect(store.deleted).toStrictEqual([]);
      expect(store.opened).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("files nothing on the member's local weekend", () =>
    Effect.gen(function* () {
      yield* reset();

      yield* runScan(new Date("2026-09-19T15:00:00.000Z"));

      expect(store.created).toStrictEqual([]);
      expect(store.deleted).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("files nothing outside the member's local morning", () =>
    Effect.gen(function* () {
      yield* reset({ pending: [pendingRow("initiation-today", "2026-09-17")] });

      yield* runScan(new Date("2026-09-17T16:00:00.000Z"));

      expect(store.created).toStrictEqual([]);
      expect(store.deleted).toStrictEqual([]);
      expect(store.opened).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens one conversation when two hourly runs land in the same local morning", () =>
    Effect.gen(function* () {
      yield* reset({ pending: [pendingRow("initiation-today", "2026-09-17")] });

      yield* runScan(new Date("2026-09-17T15:00:00.000Z"));
      yield* runScan(new Date("2026-09-17T15:59:00.000Z"));

      expect(store.created).toHaveLength(1);
      expect(store.opened).toStrictEqual(["initiation-today"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("ignores the local hour when the run forces all hours", () =>
    Effect.gen(function* () {
      yield* reset({ pending: [pendingRow("initiation-today", "2026-09-17")] });

      yield* runScan(new Date("2026-09-17T16:00:00.000Z"), true);

      expect(store.created).toHaveLength(1);
      expect(store.opened).toStrictEqual(["initiation-today"]);
    }).pipe(Effect.provide(testLayer)),
  );
});
