import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { decisionJobs, jobs, jobsToConsume } from "#jobsList";

describe("jobsToConsume", () => {
  it("keeps every registered job when decision processing is enabled", () => {
    expect(jobsToConsume(true)).toEqual(jobs);
  });

  it("omits only decision pipeline consumers when decision processing is disabled", () => {
    const consumableJobs = jobsToConsume(false);
    const consumableJobIds = Array.map(consumableJobs, ({ id }) => id);

    expect(consumableJobs).toHaveLength(jobs.length - decisionJobs.length);
    for (const { id } of decisionJobs) {
      expect(consumableJobIds).not.toContain(id);
    }
  });
});
