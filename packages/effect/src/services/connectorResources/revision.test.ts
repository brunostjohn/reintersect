import { describe, expect, it } from "@effect/vitest";
import { REFERENCE_CONTEXT_REVISION_VERSION, referenceContextRevision } from "./revision";

const run = (status: string, conclusion: string | null) => ({
  _tag: "github",
  kind: "run",
  status,
  conclusion,
});

const revisionOf = (state: string | null, details: unknown, bodyRevision: string | null = null) =>
  referenceContextRevision({ title: "Deploy", description: "", state, details, bodyRevision });

describe("referenceContextRevision", () => {
  it("is a stable sha1 of the record fields", () => {
    expect(REFERENCE_CONTEXT_REVISION_VERSION).toBe(1);
    expect(revisionOf("open", {})).toMatch(/^[0-9a-f]{40}$/u);
    expect(revisionOf("open", {})).toBe(revisionOf("open", {}));
  });

  it("ignores run progress until the run finishes", () => {
    expect(revisionOf("queued", run("queued", null))).toBe(
      revisionOf("in_progress", run("in_progress", null)),
    );
    expect(revisionOf("completed", run("completed", "success"))).not.toBe(
      revisionOf("in_progress", run("in_progress", null)),
    );
  });

  it("reads the raw state for every other record", () => {
    expect(revisionOf("open", { _tag: "linear", kind: "issue" })).not.toBe(
      revisionOf("closed", { _tag: "linear", kind: "issue" }),
    );
  });

  it("moves with the page body", () => {
    expect(revisionOf(null, {}, "hash_1")).not.toBe(revisionOf(null, {}, "hash_2"));
  });
});
