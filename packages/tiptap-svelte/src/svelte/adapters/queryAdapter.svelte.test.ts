import { describe, expect, it } from "vitest";
import { fromTanstackQuery, fromZeroQuery } from "#svelte/adapters/queryAdapter.svelte.ts";
import { hasQueryData, isQuerySettled, settledQuery } from "#svelte/adapters/reactiveQuery.ts";

interface ZeroFake<Raw> {
  current: Raw | undefined;
  details: { type: string; error?: unknown };
  stale: boolean;
}

interface TanstackFake<Raw> {
  data: Raw | undefined;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  error: unknown;
}

describe("fromZeroQuery", () => {
  it("keeps Zero's loading, incomplete, complete and stale states apart", () => {
    const query = $state<ZeroFake<string[]>>({
      current: [],
      details: { type: "unknown" },
      stale: false,
    });
    const adapted = fromZeroQuery(query);

    expect(adapted.status).toBe("loading");

    query.current = ["partial"];

    expect(adapted.status).toBe("incomplete");
    expect(hasQueryData(adapted)).toBe(true);
    expect(isQuerySettled(adapted)).toBe(false);

    query.current = ["partial", "rest"];
    query.details = { type: "complete" };
    query.stale = true;

    expect(adapted.status).toBe("complete");
    expect(adapted.current).toEqual(["partial", "rest"]);
    expect(adapted.stale).toBe(true);
    expect(adapted.details).toEqual({ source: "zero", type: "complete" });
  });

  it("reports not found only once Zero completes without a row", () => {
    const query = $state<ZeroFake<{ name: string }>>({
      current: undefined,
      details: { type: "unknown" },
      stale: false,
    });
    const adapted = fromZeroQuery(query, { transformData: ({ name }) => name.toUpperCase() });

    expect(adapted.status).toBe("loading");

    query.details = { type: "complete" };

    expect(adapted.status).toBe("notFound");
    expect(adapted.current).toBeUndefined();

    query.current = { name: "ada" };

    expect(adapted.status).toBe("complete");
    expect(adapted.current).toBe("ADA");
  });

  it("keeps the error Zero reports", () => {
    const failure = { message: "denied" };
    const query = $state<ZeroFake<string>>({
      current: undefined,
      details: { type: "error", error: failure },
      stale: false,
    });
    const adapted = fromZeroQuery(query);

    expect(adapted.status).toBe("error");
    expect(adapted.error).toBe(failure);
  });
});

describe("fromTanstackQuery", () => {
  it("goes from loading to the whole result, and marks refetches stale", () => {
    const query = $state<TanstackFake<number>>({
      data: undefined,
      status: "pending",
      fetchStatus: "fetching",
      error: null,
    });
    const adapted = fromTanstackQuery(query, { transformData: (count) => count * 2 });

    expect(adapted.status).toBe("loading");

    query.data = 21;
    query.status = "success";
    query.fetchStatus = "idle";

    expect(adapted.status).toBe("complete");
    expect(adapted.current).toBe(42);
    expect(adapted.stale).toBe(false);

    query.fetchStatus = "fetching";

    expect(adapted.stale).toBe(true);
    expect(adapted.details).toEqual({ source: "http", status: "success", fetchStatus: "fetching" });
  });

  it("maps an empty body or a recognised 404 to not found and keeps other errors", () => {
    const failure = { status: 500 };
    const query = $state<TanstackFake<string | null>>({
      data: null,
      status: "success",
      fetchStatus: "idle",
      error: null,
    });
    const adapted = fromTanstackQuery(query, {
      isNotFoundError: (error) => (error as { status?: number } | null)?.status === 404,
    });

    expect(adapted.status).toBe("notFound");

    query.status = "error";
    query.error = { status: 404 };

    expect(adapted.status).toBe("notFound");

    query.error = failure;

    expect(adapted.status).toBe("error");
    expect(adapted.error).toBe(failure);
  });
});

describe("settledQuery", () => {
  it("is complete with a value and not found without one", () => {
    expect(settledQuery("x").status).toBe("complete");
    expect(settledQuery().status).toBe("notFound");
  });
});
