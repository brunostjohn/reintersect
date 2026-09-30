import type { CatchUpMemory } from "./catchUpLines";
import { describe, expect, it } from "vitest";
import { catchUpFingerprint, selectCatchUpLines } from "./catchUpLines";

const NOW_MS = Date.UTC(2026, 6, 1, 12);
const HOUR_MS = 60 * 60 * 1000;
const CIRCLE_SLUG = "design-systems";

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
    const lines = selectCatchUpLines({
      rows: [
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
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(lines).toEqual([
      {
        kind: "decision",
        label: "Settled",
        href: "/circles/design-systems/conversation/post-decision",
        source: "conversation",
        sourceLabel: null,
        sourceId: "post-decision",
        text: "Newest decision",
      },
      {
        kind: "work_state",
        label: "Ownership and work",
        href: null,
        source: "conversation",
        sourceLabel: null,
        sourceId: `work_state-${NOW_MS - 3 * HOUR_MS}`,
        text: "Newest ownership",
      },
      {
        kind: "commitment",
        label: "Committed",
        href: null,
        source: "conversation",
        sourceLabel: null,
        sourceId: `commitment-${NOW_MS - HOUR_MS}`,
        text: "Newest commitment",
      },
    ]);
  });

  it("skips rows that have already expired and falls back to the newest live one", () => {
    const lines = selectCatchUpLines({
      rows: [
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
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(lines.map((line) => line.text)).toEqual(["Live decision"]);
  });

  it("returns nothing when no row belongs to a catch-up group", () => {
    const lines = selectCatchUpLines({
      rows: [memory({ kind: "knowledge", text: "Handbook fact", createdAt: NOW_MS - HOUR_MS })],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(lines).toEqual([]);
  });
});

describe("selectCatchUpLines with a call source", () => {
  const callMemory = (callSegmentSeq: number | null, callSegmentStartMs: number | null) =>
    ({
      ...memory({ kind: "commitment", text: "Bruno sends the brief", createdAt: NOW_MS - HOUR_MS }),
      provenance: {
        postId: "post-call",
        callSegmentSeq,
        callSegmentStartMs,
        call: {
          id: "call-1",
          postId: "post-call",
          title: null,
          post: { aiGeneratedTitle: "Partner launch" },
        },
      },
    }) as unknown as CatchUpMemory;

  it("links the recap segment and labels the call with the cited time", () => {
    const [line] = selectCatchUpLines({
      rows: [callMemory(7, 65_000)],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(line).toEqual({
      kind: "commitment",
      label: "Committed",
      href: "/circles/design-systems/conversation/post-call/call/call-1/summary?source=citation&segment=7",
      source: "call",
      sourceLabel: "Call · Partner launch · 1:05",
      sourceId: "call:call-1:7",
      text: "Bruno sends the brief",
    });
  });

  it("opens the recap without a segment when the turn is unknown", () => {
    const [line] = selectCatchUpLines({
      rows: [callMemory(null, null)],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(line?.href).toBe(
      "/circles/design-systems/conversation/post-call/call/call-1/summary?source=citation",
    );
    expect(line?.sourceLabel).toBe("Call · Partner launch");
  });
});

describe("selectCatchUpLines with core", () => {
  it("prefers the core row of a group over a newer useful one", () => {
    const lines = selectCatchUpLines({
      rows: [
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
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
      core: true,
    });

    expect(lines).toEqual([
      {
        kind: "decision",
        label: "Settled",
        href: "/circles/design-systems/conversation/post-core-decision",
        source: "conversation",
        sourceLabel: null,
        sourceId: "post-core-decision",
        text: "Core decision",
      },
    ]);
  });

  it("falls back to the newest row of a group that has settled nothing as core", () => {
    const lines = selectCatchUpLines({
      rows: [
        memory({
          kind: "decision",
          text: "Core decision",
          createdAt: NOW_MS - 4 * HOUR_MS,
          salience: "core",
        }),
        memory({ kind: "profile", text: "Older ownership", createdAt: NOW_MS - 3 * HOUR_MS }),
        memory({ kind: "work_state", text: "Newest ownership", createdAt: NOW_MS - HOUR_MS }),
      ],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
      core: true,
    });

    expect(lines.map((line) => line.text)).toEqual(["Core decision", "Newest ownership"]);
  });

  it("skips expired rows even when they are the only core one", () => {
    const lines = selectCatchUpLines({
      rows: [
        memory({
          kind: "commitment",
          text: "Expired core commitment",
          createdAt: NOW_MS - HOUR_MS,
          salience: "core",
          validUntil: NOW_MS - 1,
        }),
        memory({ kind: "commitment", text: "Live commitment", createdAt: NOW_MS - 2 * HOUR_MS }),
      ],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
      core: true,
    });

    expect(lines.map((line) => line.text)).toEqual(["Live commitment"]);
  });
});

describe("catchUpFingerprint", () => {
  it("holds through a retitle of the same source but moves on a new decision", () => {
    const linesFor = (text: string, postId: string) =>
      selectCatchUpLines({
        rows: [memory({ kind: "decision", text, createdAt: NOW_MS - HOUR_MS, postId })],
        nowMs: NOW_MS,
        circleSlug: CIRCLE_SLUG,
      });

    const original = linesFor("Ship the settings rewrite", "post-decision");
    const retitled = linesFor("Ship the settings rewrite before the mobile shell", "post-decision");
    const newDecision = linesFor("Ship the settings rewrite", "post-later-decision");

    expect(catchUpFingerprint(retitled)).toBe(catchUpFingerprint(original));
    expect(catchUpFingerprint(newDecision)).not.toBe(catchUpFingerprint(original));
  });

  it("joins every shown line and stays empty when nothing is shown", () => {
    const lines = selectCatchUpLines({
      rows: [
        memory({
          kind: "decision",
          text: "Decided",
          createdAt: NOW_MS - HOUR_MS,
          postId: "post-1",
        }),
        memory({ kind: "commitment", text: "Committed", createdAt: NOW_MS - HOUR_MS }),
      ],
      nowMs: NOW_MS,
      circleSlug: CIRCLE_SLUG,
    });

    expect(catchUpFingerprint(lines)).toBe(
      `decision:post-1|commitment:commitment-${NOW_MS - HOUR_MS}`,
    );
    expect(catchUpFingerprint([])).toBe("");
  });
});
