import type { RootEvent } from "./types";
import { describe, expect, it } from "vitest";
import { latestResumeTarget, resumeTargets } from "./rootEvents";

const OPEN_CHAIN = {
  anchor: 4,
  kind: "chain",
  complete: false,
  firstStepIndex: 2,
  lastStepIndex: 3,
  summary: { startedAt: 1000, chainOrdinal: 1 },
};

const FINGERPRINTS = ["path.content"];

const user = (id: string, sortPath: string): RootEvent => ({
  id: `${id}-event`,
  sortPath,
  userMessage: { id },
});

const assistant = (id: string, sortPath: string, persistedSteps = 0): RootEvent => ({
  id: `${id}-event`,
  sortPath,
  assistantMessage: {
    id,
    persistedSteps,
    persistedParts: persistedSteps * 2,
    completedAt: null,
    transcriptSummary:
      persistedSteps === 0
        ? null
        : {
            lastSegment: OPEN_CHAIN,
            chainCount: 2,
            pendingClientTools: [],
            fileChangeFingerprints: FINGERPRINTS,
          },
  },
});

const compaction = (sortPath: string): RootEvent => ({ id: `compaction-${sortPath}`, sortPath });

describe("latestResumeTarget", () => {
  it("targets the newest assistant message with its persisted boundary", () => {
    expect(
      latestResumeTarget([user("u1", "01"), assistant("a1", "02", 4), user("u2", "03")]),
    ).toStrictEqual({
      messageId: "a1",
      persisted: {
        parentEvent: { id: "a1-event", sortPath: "02" },
        persistedSteps: 4,
        persistedParts: 8,
        lastSegment: OPEN_CHAIN,
        chainCount: 2,
        fileChangeFingerprints: FINGERPRINTS,
      },
    });
  });

  it("starts from nothing when no summary has been written yet", () => {
    expect(latestResumeTarget([user("u1", "01"), assistant("a1", "02")])?.persisted).toStrictEqual({
      parentEvent: { id: "a1-event", sortPath: "02" },
      persistedSteps: 0,
      persistedParts: 0,
      lastSegment: null,
      chainCount: 0,
      fileChangeFingerprints: [],
    });
  });

  it("has no target before any assistant message exists", () => {
    expect(latestResumeTarget([user("u1", "01")])).toBeUndefined();
    expect(latestResumeTarget([])).toBeUndefined();
  });

  it("copies the persisted segment out of reactive rows", () => {
    const rows = $state([assistant("a1", "01", 3)]);
    const target = latestResumeTarget(rows);

    expect(target?.persisted.lastSegment).toStrictEqual(OPEN_CHAIN);
    expect(target?.persisted.fileChangeFingerprints).toStrictEqual(FINGERPRINTS);
    expect(target?.persisted.fileChangeFingerprints).not.toBe(FINGERPRINTS);
    expect(() => structuredClone(target)).not.toThrow();
  });
});

describe("resumeTargets", () => {
  it("returns every assistant message, including those a later user message follows", () => {
    const targets = resumeTargets([
      user("u1", "01"),
      assistant("a1", "02", 2),
      user("u2", "03"),
      assistant("a2", "04", 1),
      compaction("05"),
      assistant("a3", "06"),
      user("u3", "07"),
    ]);

    expect(targets.map(({ messageId }) => messageId)).toStrictEqual(["a1", "a2", "a3"]);
    expect(targets[0]?.persisted).toMatchObject({ persistedSteps: 2, persistedParts: 4 });
  });

  it("returns nothing before any assistant message exists", () => {
    expect(resumeTargets([user("u1", "01")])).toStrictEqual([]);
  });

  it("starts from nothing when the stored summary does not decode", () => {
    const [target] = resumeTargets([
      {
        id: "a1-event",
        sortPath: "01",
        assistantMessage: {
          id: "a1",
          persistedSteps: 3,
          persistedParts: 6,
          transcriptSummary: { lastSegment: { anchor: "four" }, chainCount: 2 },
        },
      },
    ]);

    expect(target?.persisted).toMatchObject({
      lastSegment: null,
      chainCount: 0,
      fileChangeFingerprints: [],
    });
  });
});
