import type { MemoryDuplicateRow } from "./duplicateGroups";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Ref } from "effect";
import { duplicateGroups } from "./duplicateGroups";

const CREATED_AT = new Date("2026-09-01T09:00:00.000Z");

const row = (
  id: string,
  text: string,
  overrides: Partial<MemoryDuplicateRow> = {},
): MemoryDuplicateRow => ({
  id,
  kind: "knowledge",
  text,
  salience: "useful",
  createdAt: CREATED_AT,
  ...overrides,
});

const idsOf = (groups: ReadonlyArray<{ readonly memories: ReadonlyArray<MemoryDuplicateRow> }>) =>
  groups.map(({ memories }) => memories.map(({ id }) => id).sort());

const OPTIONS = { maxGroups: 200, threshold: 0.5 };
const LARGE_BATCH = Array.from({ length: 600 }, (_, index) =>
  row(`memory-${index}`, `The billing service runs on Railway with deployment ${index}.`),
);

describe("duplicateGroups", () => {
  it.scopedLive("lets timers run throughout comparisons", () =>
    Effect.gen(function* () {
      const ticks = yield* Ref.make(0);

      yield* Effect.forkScoped(
        Effect.forever(
          Effect.sleep(0).pipe(Effect.zipRight(Ref.update(ticks, (count) => count + 1))),
        ),
      );

      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: LARGE_BATCH,
      });

      expect(groups).toHaveLength(1);
      expect(groups[0]?.memories).toHaveLength(LARGE_BATCH.length);
      expect(yield* Ref.get(ticks)).toBeGreaterThan(1);
    }),
  );

  it.scopedLive("can interrupt comparison work between chunks", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.forkScoped(duplicateGroups({ ...OPTIONS, rows: LARGE_BATCH }));

      yield* Effect.sleep(0);

      expect(Exit.isInterrupted(yield* Fiber.interrupt(fiber))).toBe(true);
    }),
  );

  it.live("groups memories that repeat the same fact and leaves a lone memory out", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "The billing service runs on Railway today."),
          row("c", "Mara reviews the onboarding copy."),
        ],
      });

      expect(idsOf(groups)).toStrictEqual([["a", "b"]]);
    }),
  );

  it.live("joins a chain of similar memories into one group", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: [row("a", "alpha beta"), row("b", "alpha beta gamma"), row("c", "beta gamma")],
      });

      expect(idsOf(groups)).toStrictEqual([["a", "b", "c"]]);
    }),
  );

  it.live("never groups memories of different kinds", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "The billing service runs on Railway.", { kind: "decision" }),
        ],
      });

      expect(groups).toStrictEqual([]);
    }),
  );

  it.live("leaves memories that share too few words apart", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "Bruno prefers the command before the explanation."),
        ],
      });

      expect(groups).toStrictEqual([]);
    }),
  );

  it.live("orders groups by size and caps how many come back", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        maxGroups: 1,
        threshold: 0.5,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "The billing service runs on Railway today."),
          row("c", "Meilisearch holds the memories index."),
          row("d", "Meilisearch holds the memories index now."),
          row("e", "Meilisearch holds the memories index right now."),
        ],
      });

      expect(idsOf(groups)).toStrictEqual([["c", "d", "e"]]);
    }),
  );

  it.live("orders the memories of a group newest first", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        ...OPTIONS,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "The billing service runs on Railway today.", {
            createdAt: new Date("2026-09-10T09:00:00.000Z"),
          }),
        ],
      });

      expect(groups[0]?.memories.map(({ id }) => id)).toStrictEqual(["b", "a"]);
    }),
  );

  it.live("returns nothing when no group is allowed", () =>
    Effect.gen(function* () {
      const groups = yield* duplicateGroups({
        maxGroups: 0,
        threshold: 0.5,
        rows: [
          row("a", "The billing service runs on Railway."),
          row("b", "The billing service runs on Railway today."),
        ],
      });

      expect(groups).toStrictEqual([]);
    }),
  );
});
