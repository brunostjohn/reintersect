import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { agentMemoryJobs, decisionJobs, jobs, jobsToConsume, slackImportJobs } from "#jobsList";

const MEILISEARCH_MEMORY_JOB_IDS = [
  "sync-memory-to-meilisearch",
  "reindex-memories-in-meilisearch",
];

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

  it("omits every agent memory consumer, sweep included, when memory processing is disabled", () => {
    const consumableJobIds = Array.map(jobsToConsume(true, false), ({ id }) => id);
    const agentMemoryJobIds = Array.map(agentMemoryJobs, ({ id }) => id);

    expect(agentMemoryJobIds).toContain("sweep-repository-memory-availability");
    for (const id of agentMemoryJobIds) {
      expect(consumableJobIds).not.toContain(id);
    }
  });

  it("keeps the memory search consumers outside the agent memory kill switch", () => {
    const consumableJobIds = Array.map(jobsToConsume(true, false), ({ id }) => id);

    for (const id of MEILISEARCH_MEMORY_JOB_IDS) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("keeps the call listener outside both kill switches", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(consumableJobIds).toContain("listen-call");
  });

  it("consumes every Slack import job whatever the processing switches say", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(Array.map(slackImportJobs, ({ id }) => id)).toContain("slack-import-fold");

    for (const { id } of slackImportJobs) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("keeps Backfill Central available while domain processing is disabled", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(consumableJobIds).toContain("run-backfill");
    expect(consumableJobIds).toContain("recover-backfills");
  });
});
