import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { REFERENCE_CONTEXT_THREAD_MIN_PROSE } from "#referenceContext/config";
import {
  alreadyDecided,
  contentAvailable,
  type GateInput,
  postCap,
  recordReady,
  runGates,
  threadSubstance,
  workspaceCap,
} from "#referenceContext/gates";

const SYNCED_AT = new Date("2026-09-24T10:00:00Z");
const REVISION = "rev-2";
const SUBSTANTIAL_PROSE = "a".repeat(REFERENCE_CONTEXT_THREAD_MIN_PROSE);

const PASSING: GateInput = {
  content: { facts: [], memoryCount: 0, text: "The page body." },
  currentRevision: REVISION,
  dailyCap: 300,
  generatedCount: 0,
  generatedLast24h: 0,
  prior: null,
  prose: SUBSTANTIAL_PROSE,
  record: { goneAt: null, syncedAt: SYNCED_AT },
};

describe("recordReady", () => {
  it("waits for a record that has not synced", () => {
    expect(recordReady({ goneAt: null, syncedAt: null })).toEqual(Option.some("not_synced"));
  });

  it("stops on a record that is gone", () => {
    expect(recordReady({ goneAt: SYNCED_AT, syncedAt: SYNCED_AT })).toEqual(
      Option.some("record_gone"),
    );
  });

  it("passes a synced live record", () => {
    expect(recordReady({ goneAt: null, syncedAt: SYNCED_AT })).toEqual(Option.none());
  });
});

describe("alreadyDecided", () => {
  const decided = Option.some("already_decided");

  it("stops on a ready line at the same revision and reruns on a new one", () => {
    const prior = { attempts: 1, reason: null, recordRevision: REVISION, status: "ready" } as const;

    expect(alreadyDecided(prior, REVISION)).toEqual(decided);
    expect(alreadyDecided(prior, "rev-3")).toEqual(Option.none());
  });

  it("stops on a model skip and an invariant failure at the same revision", () => {
    expect(
      alreadyDecided(
        { attempts: 1, reason: "nothing_to_add", recordRevision: REVISION, status: "skipped" },
        REVISION,
      ),
    ).toEqual(decided);
    expect(
      alreadyDecided(
        { attempts: 1, reason: "invariant_title", recordRevision: REVISION, status: "failed" },
        REVISION,
      ),
    ).toEqual(decided);
  });

  it("stops on a line held back for another voice at the same revision", () => {
    const prior = {
      attempts: 1,
      reason: "voice_taken",
      recordRevision: REVISION,
      status: "skipped",
    } as const;

    expect(alreadyDecided(prior, REVISION)).toEqual(decided);
    expect(alreadyDecided(prior, "rev-3")).toEqual(Option.none());
  });

  it("reruns a gate skip, which never records a revision", () => {
    expect(
      alreadyDecided(
        { attempts: 0, reason: "thread_too_thin", recordRevision: null, status: "skipped" },
        REVISION,
      ),
    ).toEqual(Option.none());
    expect(
      alreadyDecided(
        { attempts: 0, reason: "post_cap", recordRevision: REVISION, status: "skipped" },
        REVISION,
      ),
    ).toEqual(Option.none());
  });

  it("stops generation failures only once the attempts are exhausted", () => {
    expect(
      alreadyDecided(
        { attempts: 5, reason: "timeout", recordRevision: REVISION, status: "failed" },
        REVISION,
      ),
    ).toEqual(Option.none());
    expect(
      alreadyDecided(
        { attempts: 6, reason: "generation", recordRevision: "rev-1", status: "failed" },
        REVISION,
      ),
    ).toEqual(decided);
  });

  it("passes a pending row", () => {
    expect(
      alreadyDecided(
        { attempts: 0, reason: null, recordRevision: REVISION, status: "pending" },
        REVISION,
      ),
    ).toEqual(Option.none());
  });
});

describe("caps", () => {
  it("stops at eight generated lines per post", () => {
    expect(postCap(7)).toEqual(Option.none());
    expect(postCap(8)).toEqual(Option.some("post_cap"));
  });

  it("stops at the workspace daily cap", () => {
    expect(workspaceCap(299, 300)).toEqual(Option.none());
    expect(workspaceCap(300, 300)).toEqual(Option.some("workspace_cap"));
  });
});

describe("threadSubstance", () => {
  it("stops a thread with too little prose, ignoring surrounding whitespace", () => {
    expect(threadSubstance(`  ${"a".repeat(REFERENCE_CONTEXT_THREAD_MIN_PROSE - 1)}  `)).toEqual(
      Option.some("thread_too_thin"),
    );
    expect(threadSubstance(SUBSTANTIAL_PROSE)).toEqual(Option.none());
  });
});

describe("contentAvailable", () => {
  it("stops when there is no text, no extra facts and no memory", () => {
    expect(contentAvailable({ facts: [], memoryCount: 0, text: "  " })).toEqual(
      Option.some("no_content"),
    );
    expect(contentAvailable({ facts: [], memoryCount: 0, text: null })).toEqual(
      Option.some("no_content"),
    );
  });

  it("passes on any one of text, facts or memory", () => {
    expect(contentAvailable({ facts: [], memoryCount: 0, text: "Body" })).toEqual(Option.none());
    expect(contentAvailable({ facts: ["Author: Ana"], memoryCount: 0, text: null })).toEqual(
      Option.none(),
    );
    expect(contentAvailable({ facts: [], memoryCount: 1, text: null })).toEqual(Option.none());
  });
});

describe("runGates", () => {
  it("passes when every gate passes", () => {
    expect(runGates(PASSING)).toEqual(Option.none());
  });

  it("returns the first stop in gate order", () => {
    expect(
      runGates({
        ...PASSING,
        generatedCount: 8,
        prose: "",
        record: { goneAt: null, syncedAt: null },
      }),
    ).toEqual(Option.some("not_synced"));
    expect(
      runGates({
        ...PASSING,
        generatedCount: 8,
        generatedLast24h: 300,
        prior: { attempts: 1, reason: null, recordRevision: REVISION, status: "ready" },
      }),
    ).toEqual(Option.some("already_decided"));
    expect(runGates({ ...PASSING, generatedCount: 8, generatedLast24h: 300 })).toEqual(
      Option.some("post_cap"),
    );
    expect(runGates({ ...PASSING, generatedLast24h: 300, prose: "" })).toEqual(
      Option.some("workspace_cap"),
    );
    expect(
      runGates({ ...PASSING, content: { facts: [], memoryCount: 0, text: null }, prose: "" }),
    ).toEqual(Option.some("thread_too_thin"));
    expect(runGates({ ...PASSING, content: { facts: [], memoryCount: 0, text: null } })).toEqual(
      Option.some("no_content"),
    );
  });
});
