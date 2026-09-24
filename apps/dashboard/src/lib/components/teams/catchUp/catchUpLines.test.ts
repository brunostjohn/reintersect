import type { CatchUpMemory } from "./catchUpLines";
import { describe, expect, it } from "vitest";
import { catchUpFingerprint, selectCatchUpLines } from "./catchUpLines";

const NOW_MS = Date.UTC(2026, 6, 1, 12);
const HOUR_MS = 60 * 60 * 1000;

interface MemoryOverrides {
  readonly kind: CatchUpMemory["kind"];
  readonly text: string;
  readonly createdAt: number;
  readonly postId?: string;
  readonly salience?: CatchUpMemory["salience"];
  readonly validUntil?: number;
}

const memory = ({ kind, text, createdAt, postId, salience, validUntil }: MemoryOverrides) =>
  ({
    id: `${kind}-${createdAt}`,
    kind,
    text,
    createdAt,
    salience: salience ?? "useful",
    validUntil: validUntil ?? null,
    provenance: postId === undefined ? undefined : { postId },
  }) as unknown as CatchUpMemory;

describe("selectCatchUpLines", () => {
  it("takes the newest of each group in decision, ownership, commitment order", () => {
    const lines = selectCatchUpLines(
      [
        memory({ kind: "commitment", text: "Newest commitment", createdAt: NOW_MS - HOUR_MS }),
        memory({ kind: "decision", text: "Older decision", createdAt: NOW_MS - 5 * HOUR_MS }),
        memory({
          kind: "decision",
          text: "Newest decision",
          createdAt: NOW_MS - 2 * HOUR_MS,
          postId: "post-decision",
        }),
        memory({ kind: "profile", text: "Older ownership", createdAt: NOW_MS - 4 * HOUR_MS }),
        memory({ kind: "work_state", text: "Newest ownership", createdAt: NOW_MS - 3 * HOUR_MS }),
      ],
      NOW_MS,
    );

    expect(lines).toEqual([
      {
        kind: "decision",
        label: "Decided",
        postId: "post-decision",
        sourceId: "post-decision",
        text: "Newest decision",
      },
      {
        kind: "work_state",
        label: "Ownership and work",
        postId: null,
        sourceId: `work_state-${NOW_MS - 3 * HOUR_MS}`,
        text: "Newest ownership",
      },
      {
        kind: "commitment",
        label: "Committed",
        postId: null,
        sourceId: `commitment-${NOW_MS - HOUR_MS}`,
        text: "Newest commitment",
      },
    ]);
  });

  it("skips rows that have already expired and falls back to the newest live one", () => {
    const lines = selectCatchUpLines(
      [
        memory({
          kind: "decision",
          text: "Expired decision",
          createdAt: NOW_MS - HOUR_MS,
          validUntil: NOW_MS - 1,
        }),
        memory({ kind: "decision", text: "Live decision", createdAt: NOW_MS - 2 * HOUR_MS }),
        memory({
          kind: "commitment",
          text: "Expired commitment",
          createdAt: NOW_MS - HOUR_MS,
          validUntil: NOW_MS - 1,
        }),
      ],
      NOW_MS,
    );

    expect(lines.map((line) => line.text)).toEqual(["Live decision"]);
  });

  it("returns nothing when no row belongs to a catch-up group", () => {
    const lines = selectCatchUpLines(
      [memory({ kind: "knowledge", text: "Handbook fact", createdAt: NOW_MS - HOUR_MS })],
      NOW_MS,
    );

    expect(lines).toEqual([]);
  });
});

describe("selectCatchUpLines with core", () => {
  it("prefers the core row of a group over a newer useful one", () => {
    const lines = selectCatchUpLines(
      [
        memory({ kind: "decision", text: "Newest decision", createdAt: NOW_MS - HOUR_MS }),
        memory({
          kind: "decision",
          text: "Core decision",
          createdAt: NOW_MS - 4 * HOUR_MS,
          postId: "post-core-decision",
          salience: "core",
        }),
        memory({
          kind: "decision",
          text: "Older core decision",
          createdAt: NOW_MS - 6 * HOUR_MS,
          salience: "core",
        }),
      ],
      NOW_MS,
      true,
    );

    expect(lines).toEqual([
      {
        kind: "decision",
        label: "Decided",
        postId: "post-core-decision",
        sourceId: "post-core-decision",
        text: "Core decision",
      },
    ]);
  });

  it("falls back to the newest row of a group that has settled nothing as core", () => {
    const lines = selectCatchUpLines(
      [
        memory({
          kind: "decision",
          text: "Core decision",
          createdAt: NOW_MS - 4 * HOUR_MS,
          salience: "core",
        }),
        memory({ kind: "profile", text: "Older ownership", createdAt: NOW_MS - 3 * HOUR_MS }),
        memory({ kind: "work_state", text: "Newest ownership", createdAt: NOW_MS - HOUR_MS }),
      ],
      NOW_MS,
      true,
    );

    expect(lines.map((line) => line.text)).toEqual(["Core decision", "Newest ownership"]);
  });

  it("skips expired rows even when they are the only core one", () => {
    const lines = selectCatchUpLines(
      [
        memory({
          kind: "commitment",
          text: "Expired core commitment",
          createdAt: NOW_MS - HOUR_MS,
          salience: "core",
          validUntil: NOW_MS - 1,
        }),
        memory({ kind: "commitment", text: "Live commitment", createdAt: NOW_MS - 2 * HOUR_MS }),
      ],
      NOW_MS,
      true,
    );

    expect(lines.map((line) => line.text)).toEqual(["Live commitment"]);
  });
});

describe("catchUpFingerprint", () => {
  it("holds through a retitle of the same source but moves on a new decision", () => {
    const linesFor = (text: string, postId: string) =>
      selectCatchUpLines(
        [memory({ kind: "decision", text, createdAt: NOW_MS - HOUR_MS, postId })],
        NOW_MS,
      );

    const original = linesFor("Ship the settings rewrite", "post-decision");
    const retitled = linesFor("Ship the settings rewrite before the mobile shell", "post-decision");
    const newDecision = linesFor("Ship the settings rewrite", "post-later-decision");

    expect(catchUpFingerprint(retitled)).toBe(catchUpFingerprint(original));
    expect(catchUpFingerprint(newDecision)).not.toBe(catchUpFingerprint(original));
  });

  it("joins every shown line and stays empty when nothing is shown", () => {
    const lines = selectCatchUpLines(
      [
        memory({
          kind: "decision",
          text: "Decided",
          createdAt: NOW_MS - HOUR_MS,
          postId: "post-1",
        }),
        memory({ kind: "commitment", text: "Committed", createdAt: NOW_MS - HOUR_MS }),
      ],
      NOW_MS,
    );

    expect(catchUpFingerprint(lines)).toBe(
      `decision:post-1|commitment:commitment-${NOW_MS - HOUR_MS}`,
    );
    expect(catchUpFingerprint([])).toBe("");
  });
});
