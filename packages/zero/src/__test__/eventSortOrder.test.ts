import { describe, expect, it } from "@effect/vitest";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createTestPgliteLayer, PgliteTestService } from "#__test__/index";

const adversarialSortPaths = (): string[] => {
  const paths: string[] = [];

  for (const rootIndex of [0, 1, 2]) {
    const root = deterministicUlid(1000 * (rootIndex + 1), `root${rootIndex}`);
    paths.push(root);

    for (const childIndex of [0, 1, 2, 3]) {
      const child = deterministicUlid(
        500 + childIndex * 997 + rootIndex * 13,
        `child${rootIndex}${childIndex}`,
      );
      paths.push(buildSortPath(root, child));
    }
  }

  paths.push(deterministicUlid(5000, "tie-a"), deterministicUlid(5000, "tie-b"));

  return paths;
};

describe("[zero] event sortPath ordering", () => {
  it.effect(
    "postgres ORDER BY agrees with plain JS string sort",
    Effect.fn(
      function* () {
        const { pglite } = yield* PgliteTestService;

        const paths = adversarialSortPaths();
        const jsSorted = [...paths].sort();

        const result = yield* Effect.promise(() =>
          pglite.query<{ v: string }>("SELECT v FROM unnest($1::text[]) v ORDER BY v ASC", [paths]),
        );

        expect(result.rows.map(({ v }) => v)).toEqual(jsSorted);
      },
      Effect.provide(createTestPgliteLayer(false)),
    ),
  );

  it.effect(
    "threads stay contiguous: every child sorts directly under its root",
    Effect.fn(
      function* () {
        const { pglite } = yield* PgliteTestService;

        const paths = adversarialSortPaths();
        const result = yield* Effect.promise(() =>
          pglite.query<{ v: string }>("SELECT v FROM unnest($1::text[]) v ORDER BY v ASC", [paths]),
        );

        const sorted = result.rows.map(({ v }) => v);
        const rootOf = (path: string) => path.slice(0, 26);
        const seenRoots = sorted.map(rootOf);

        const firstSeen = new Map<string, number>();
        for (const [index, root] of seenRoots.entries()) {
          const existing = firstSeen.get(root);
          if (existing === undefined) {
            firstSeen.set(root, index);
          } else {
            expect(seenRoots.slice(existing, index + 1).every((r) => r === root)).toBe(true);
          }
        }
      },
      Effect.provide(createTestPgliteLayer(false)),
    ),
  );
});
