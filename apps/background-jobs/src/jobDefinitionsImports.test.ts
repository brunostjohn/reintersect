import { expect, it, vi } from "vitest";
import { jobDefinitions } from "#jobDefinitionsList";

vi.mock("#lib/jobs/implementJob", () => {
  throw new Error("Scheduling definitions must not load job implementations");
});

it("loads the scheduling registry without transitive job implementations", () => {
  expect(jobDefinitions.length).toBeGreaterThan(0);
});
