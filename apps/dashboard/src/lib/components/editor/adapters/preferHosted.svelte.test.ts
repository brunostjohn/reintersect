import { describe, expect, it } from "vitest";
import { mapQuery, preferHosted } from "./preferHosted.svelte";

interface Row {
  readonly id: string;
  readonly version: number;
}

interface Source {
  live: Row | null | undefined;
  type: string;
  hosted: Row | undefined;
}

const harness = (initial: Source) => {
  const source = $state<Source>(initial);
  const query = preferHosted<Row | null, { readonly row: Row } | null>({
    live: {
      get current() {
        return source.live;
      },
      get details() {
        return { type: source.type };
      },
    },
    hosted: () => source.hosted,
    same: (live, hosted) => live.version === hosted.version,
    transform: (row) => (row === null ? null : { row }),
  });

  return { source, query };
};

const HOSTED: Row = { id: "block-1", version: 1 };

describe("preferHosted", () => {
  it("paints the row the page preloaded while the block's own query has not started", () => {
    const { query } = harness({ live: undefined, type: "unknown", hosted: HOSTED });

    expect(query.current).toEqual({ row: HOSTED });
    expect(query.status).toBe("complete");
  });

  it("keeps the preloaded object when the live row reports the same version", () => {
    const { source, query } = harness({ live: undefined, type: "unknown", hosted: HOSTED });
    const first = query.current;

    source.live = { id: "block-1", version: 1 };
    source.type = "complete";

    expect(query.current).toBe(first);
    expect(query.current?.row).toEqual(HOSTED);
  });

  it("follows the live row once it is newer than the page's snapshot", () => {
    const { source, query } = harness({ live: undefined, type: "unknown", hosted: HOSTED });
    const newer = { id: "block-1", version: 2 };

    source.live = newer;
    source.type = "complete";

    expect(query.current?.row).toEqual(newer);
    expect(query.status).toBe("complete");
  });

  it("trusts a settled absence over the page's snapshot, as Zero reports it", () => {
    const { source, query } = harness({ live: undefined, type: "unknown", hosted: HOSTED });

    source.type = "complete";

    expect(query.current).toBeUndefined();
    expect(query.status).toBe("notFound");
  });

  it("keeps the preloaded row when the block's own query fails", () => {
    const { source, query } = harness({ live: undefined, type: "unknown", hosted: HOSTED });

    source.type = "error";

    expect(query.current).toEqual({ row: HOSTED });
    expect(query.status).toBe("complete");
  });

  it("behaves like the live query when the page holds no row", () => {
    const { source, query } = harness({ live: undefined, type: "unknown", hosted: undefined });

    expect(query.status).toBe("loading");

    source.live = HOSTED;

    expect(query.status).toBe("incomplete");
  });
});

describe("preferHosted lists", () => {
  it("reports a settled empty list as known, so a poll with no votes paints its results row", () => {
    const rows = $state<{ current: ReadonlyArray<string>; type: string }>({
      current: [],
      type: "complete",
    });
    const query = mapQuery(
      preferHosted<ReadonlyArray<string>, ReadonlyArray<string>>({
        live: {
          get current() {
            return rows.current;
          },
          get details() {
            return { type: rows.type };
          },
        },
        hosted: () => undefined,
        same: () => false,
        transform: (values) => values,
      }),
      (values) => values.length,
    );

    expect(query.status).toBe("complete");
    expect(query.current).toBe(0);
  });
});
