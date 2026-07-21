import type { QueryResultType } from "@reintersect/database/zero";
import type { developerQueries } from "@/queries/developer";
import { describe, expect, expectTypeOf, it } from "vitest";
import { schema } from "@/schema";

describe("dashboard Zero schema", () => {
  it("synchronizes the Better Auth API-key table directly", () => {
    expect(schema.tables).toHaveProperty("apikey");
    expect(schema.tables.apikey.columns).toHaveProperty("metadata");
  });

  it("exposes stored metadata for strict dashboard scoping", () => {
    expectTypeOf<QueryResultType<typeof developerQueries.apiKeys>[number]>().toHaveProperty(
      "metadata",
    );
    expectTypeOf<QueryResultType<typeof developerQueries.apiKeys>[number]>().toHaveProperty(
      "enabled",
    );
  });
});
