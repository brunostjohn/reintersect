import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { agentMemoryJobs, chatImportJobs, decisionJobs, jobs, jobsToConsume } from "#jobsList";

const MEILISEARCH_MEMORY_JOB_IDS = [
  "sync-memory-to-meilisearch",
  "sync-memories-to-meilisearch",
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

  it("consumes every chat import job whatever the processing switches say", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(Array.map(chatImportJobs, ({ id }) => id)).toContain("chat-import-fold");

    for (const { id } of chatImportJobs) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("keeps direct message reference capture outside both kill switches", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(consumableJobIds).toContain("bind-direct-message-references");
  });

  it("keeps conversation link and resource binding outside both kill switches, registered once", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);
    const registeredJobIds = Array.map(jobs, ({ id }) => id);
    const agentMemoryJobIds = Array.map(agentMemoryJobs, ({ id }) => id);

    for (const id of ["bind-post-links", "bind-post-resources"]) {
      expect(consumableJobIds).toContain(id);
      expect(agentMemoryJobIds).not.toContain(id);
      expect(Array.filter(registeredJobIds, (registered) => registered === id)).toHaveLength(1);
    }
  });

  it("consumes the story jobs whatever the processing switches say", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    for (const id of [
      "sweep-story-units",
      "assign-story-units",
      "detect-story-themes",
      "write-story-brief",
      "distill-stories",
      "distill-story",
    ]) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("always consumes the story evidence purge, its citation sweep and story agent requests", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    for (const id of ["purge-story-evidence", "sweep-story-citations", "run-story-agent-request"]) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("always consumes the story regate, its nightly gate check and the brief refilter", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    for (const id of [
      "regate-story-sources",
      "check-story-source-gates",
      "refilter-story-briefs",
    ]) {
      expect(consumableJobIds).toContain(id);
    }
  });

  it("always consumes the memory narrowing that follows a source narrowing", () => {
    expect(Array.map(jobsToConsume(false, false), ({ id }) => id)).toContain(
      "narrow-source-memories",
    );
  });

  it("always records people's story edits as steers", () => {
    expect(Array.map(jobsToConsume(false, false), ({ id }) => id)).toContain("record-story-edit");
  });

  it("writes story corrections into memory only while memory processing is on", () => {
    expect(Array.map(jobsToConsume(true), ({ id }) => id)).toContain("record-story-memory");
    expect(Array.map(jobsToConsume(true, false), ({ id }) => id)).not.toContain(
      "record-story-memory",
    );
  });

  it("keeps Backfill Central available while domain processing is disabled", () => {
    const consumableJobIds = Array.map(jobsToConsume(false, false), ({ id }) => id);

    expect(consumableJobIds).toContain("run-backfill");
    expect(consumableJobIds).toContain("recover-backfills");
  });
});
