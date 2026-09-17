import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMORY_ID,
  FORGOTTEN_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { MEMORY_RECENT_USES_KEPT, markMemoriesUsed } from "./usage";

const USED_AT = new Date("2026-09-15T12:00:00.000Z");

const OTHER_ORGANIZATION_ID = "org0notreintersect00001";

const mark = (memoryIds: ReadonlyArray<string>, usedAt = USED_AT) =>
  markMemoriesUsed({ memoryIds, organizationId: REINTERSECT_ORG_ID, reason: "injected", usedAt });

const usage = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.findUniqueOrThrow({
      where: { id: memoryId },
      select: { lastUsedAt: true, recentUses: true, updatedAt: true, useCount: true },
    }),
  );

describe("markMemoriesUsed", () => {
  it.effect(
    "records the use without touching the row's updatedAt",
    () =>
      Effect.gen(function* () {
        const before = yield* usage(BRUNO_MEMORY_ID);

        expect(before.lastUsedAt).toBeNull();
        expect(before.useCount).toBe(0);
        expect(yield* mark([BRUNO_MEMORY_ID])).toStrictEqual([BRUNO_MEMORY_ID]);

        const after = yield* usage(BRUNO_MEMORY_ID);

        expect(after.lastUsedAt).toStrictEqual(USED_AT);
        expect(after.useCount).toBe(1);
        expect(after.recentUses).toStrictEqual([USED_AT]);
        expect(after.updatedAt).toStrictEqual(before.updatedAt);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps only the most recent uses, newest first",
    () =>
      Effect.gen(function* () {
        const uses = Array.from(
          { length: MEMORY_RECENT_USES_KEPT + 4 },
          (_, index) => new Date(USED_AT.getTime() + index * 60_000),
        );

        for (const usedAt of uses) {
          yield* mark([BRUNO_MEMORY_ID], usedAt);
        }

        const after = yield* usage(BRUNO_MEMORY_ID);

        expect(after.useCount).toBe(uses.length);
        expect(after.recentUses).toHaveLength(MEMORY_RECENT_USES_KEPT);
        expect(after.recentUses).toStrictEqual(
          [...uses].reverse().slice(0, MEMORY_RECENT_USES_KEPT),
        );
        expect(after.lastUsedAt).toStrictEqual(uses[uses.length - 1]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never touches a forgotten row",
    () =>
      Effect.gen(function* () {
        expect(yield* mark([FORGOTTEN_MEMORY_ID])).toStrictEqual([]);

        const after = yield* usage(FORGOTTEN_MEMORY_ID);

        expect(after.lastUsedAt).toBeNull();
        expect(after.useCount).toBe(0);
        expect(after.recentUses).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never touches a row in another workspace",
    () =>
      Effect.gen(function* () {
        const marked = yield* markMemoriesUsed({
          memoryIds: [BRUNO_MEMORY_ID],
          organizationId: OTHER_ORGANIZATION_ID,
          reason: "searched",
          usedAt: USED_AT,
        });

        expect(marked).toStrictEqual([]);
        expect((yield* usage(BRUNO_MEMORY_ID)).lastUsedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "marks every live id it was given and ignores an unknown one",
    () =>
      Effect.gen(function* () {
        const marked = yield* mark([
          BRUNO_MEMORY_ID,
          REINTERSECT_WORKSPACE_MEMORY_ID,
          "mem0missingmemoryid00001",
        ]);

        expect([...marked].sort()).toStrictEqual(
          [BRUNO_MEMORY_ID, REINTERSECT_WORKSPACE_MEMORY_ID].sort(),
        );
        expect((yield* usage(REINTERSECT_WORKSPACE_MEMORY_ID)).useCount).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing without ids",
    () =>
      Effect.gen(function* () {
        expect(yield* mark([])).toStrictEqual([]);
        expect((yield* usage(BRUNO_MEMORY_ID)).useCount).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
