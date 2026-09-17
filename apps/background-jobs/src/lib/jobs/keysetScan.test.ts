import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { scanKeyset } from "./keysetScan";

interface Row {
  readonly id: string;
}

const PAGE_SIZE = 2;

const rows = (...ids: ReadonlyArray<string>): ReadonlyArray<Row> => ids.map((id) => ({ id }));

const pagedSource = (pages: ReadonlyArray<ReadonlyArray<Row>>) => {
  const seen: string[] = [];

  return {
    seen,
    loadPage: (after: string | null) =>
      Effect.sync(() => {
        seen.push(after ?? "start");

        return pages[seen.length - 1] ?? Array.empty<Row>();
      }),
  };
};

describe("scanKeyset", () => {
  it.effect("reads one page and stops when the page is short", () =>
    Effect.gen(function* () {
      const source = pagedSource([rows("a")]);

      const scan = yield* scanKeyset({
        cursorOf: ({ id }) => id,
        loadPage: source.loadPage,
        pageSize: PAGE_SIZE,
      });

      expect(scan.pages).toBe(1);
      expect(scan.rows).toStrictEqual(rows("a"));
      expect(source.seen).toStrictEqual(["start"]);
    }),
  );

  it.effect("follows the cursor of the last row through every full page", () =>
    Effect.gen(function* () {
      const source = pagedSource([rows("a", "b"), rows("c", "d"), rows("e")]);

      const scan = yield* scanKeyset({
        cursorOf: ({ id }) => id,
        loadPage: source.loadPage,
        pageSize: PAGE_SIZE,
      });

      expect(scan.pages).toBe(3);
      expect(scan.rows).toStrictEqual(rows("a", "b", "c", "d", "e"));
      expect(source.seen).toStrictEqual(["start", "b", "d"]);
    }),
  );

  it.effect("returns nothing for an empty source", () =>
    Effect.gen(function* () {
      const source = pagedSource([]);

      const scan = yield* scanKeyset({
        cursorOf: ({ id }) => id,
        loadPage: source.loadPage,
        pageSize: PAGE_SIZE,
      });

      expect(scan.pages).toBe(1);
      expect(scan.rows).toStrictEqual([]);
    }),
  );

  it.effect("fails with the error of the page it could not read", () =>
    Effect.gen(function* () {
      const failure = yield* scanKeyset({
        cursorOf: ({ id }: Row) => id,
        loadPage: () => Effect.fail("page unavailable" as const),
        pageSize: PAGE_SIZE,
      }).pipe(Effect.flip);

      expect(failure).toBe("page unavailable");
    }),
  );
});
