import { dehydrate, QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it } from "vitest";
import { shouldPersistQuery, UNPERSISTED_QUERY_META } from "./queryPersistence";

describe("shouldPersistQuery", () => {
  it("keeps a query that opts out of the saved cache out of it", async () => {
    const client = new QueryClient();

    await client.prefetchQuery({ queryKey: ["kept"], queryFn: () => 1 });
    await client.prefetchQuery({
      queryKey: ["live"],
      queryFn: () => 2,
      meta: UNPERSISTED_QUERY_META,
    });

    const saved = dehydrate(client, { shouldDehydrateQuery: shouldPersistQuery });

    expect(saved.queries.map(({ queryKey }) => queryKey)).toEqual([["kept"]]);
  });
});
