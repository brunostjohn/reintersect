import type { CallDebrief } from "@reintersect/calls";
import type { EncodedDebrief } from "./debriefFixtures";
import type { DebriefKeepState, DebriefMemoryInput } from "./types";
import { CALL_DEBRIEF_SOURCES_MAX } from "@reintersect/zero";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { DEBRIEF_MEMORIES, DEBRIEF_STORY_FIXTURES, debriefMemory } from "./debriefFixtures";
import {
  debriefMemoryIds,
  debriefSeqs,
  debriefView,
  freshDebrief,
  sourcesReady,
} from "./debriefModel";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const SUMMARY_AT = Date.UTC(2026, 8, 29, 16, 0);

const TODAY = "2026-09-29";

const VENDOR = DEBRIEF_STORY_FIXTURES.vendor;

const decoded = (debrief: EncodedDebrief) =>
  Option.getOrThrow(
    freshDebrief({ row: { debrief, updatedAt: SUMMARY_AT }, summaryAt: SUMMARY_AT }),
  );

interface ViewOptions {
  readonly debrief?: CallDebrief;
  readonly memories?: readonly DebriefMemoryInput[];
  readonly states?: ReadonlyMap<string, DebriefKeepState>;
  readonly today?: string;
}

const view = ({
  debrief = decoded(VENDOR.debrief),
  memories = VENDOR.memories,
  states = new Map(),
  today = TODAY,
}: ViewOptions = {}) => debriefView({ debrief, memories, states, today });

const carriedIds = (options: ViewOptions = {}) =>
  Option.match(view(options), {
    onNone: () => [],
    onSome: ({ carried }) => carried.map(({ memoryId }) => memoryId),
  });

describe("freshDebrief", () => {
  it("decodes the synced row, with each carried source date as a Date", () => {
    const debrief = decoded(VENDOR.debrief);

    expect(debrief.lede?.text).toBe(VENDOR.debrief.lede?.text);
    expect(debrief.carried[0]?.source.at).toEqual(new Date(Date.UTC(2026, 8, 2, 15, 0)));
  });

  it("hides a debrief written before the current summary", () => {
    expect(
      freshDebrief({
        row: { debrief: VENDOR.debrief, updatedAt: SUMMARY_AT - 1 },
        summaryAt: SUMMARY_AT,
      }),
    ).toEqual(Option.none());
    expect(
      freshDebrief({
        row: { debrief: VENDOR.debrief, updatedAt: SUMMARY_AT },
        summaryAt: SUMMARY_AT,
      }),
    ).toSatisfy(Option.isSome);
  });

  it("shows nothing without a row, a summary, a readable body or any content", () => {
    const row = { debrief: VENDOR.debrief, updatedAt: SUMMARY_AT };

    expect(freshDebrief({ row: undefined, summaryAt: SUMMARY_AT })).toEqual(Option.none());
    expect(freshDebrief({ row, summaryAt: null })).toEqual(Option.none());
    expect(
      freshDebrief({
        row: { ...row, debrief: { ...VENDOR.debrief, schemaVersion: 2 } },
        summaryAt: SUMMARY_AT,
      }),
    ).toEqual(Option.none());
    expect(
      freshDebrief({
        row: { ...row, debrief: { ...VENDOR.debrief, lede: null, annotations: [], carried: [] } },
        summaryAt: SUMMARY_AT,
      }),
    ).toEqual(Option.none());
  });
});

describe("debriefMemoryIds and debriefSeqs", () => {
  it("asks for carried promises first, then each memory cite once, without the prefix", () => {
    expect(debriefMemoryIds(decoded(VENDOR.debrief))).toEqual([
      "soc2",
      "refs",
      "questionnaire",
      "price22",
      "securitythread",
      "securitydecision",
      "auditticket",
    ]);
  });

  it("stops at the query's limit", () => {
    const many = {
      ...VENDOR.debrief,
      annotations: Array.from({ length: 20 }, (_, index) => ({
        target: { _tag: "nextStep" as const, index: 0 },
        kind: "history" as const,
        text: "Seen before.",
        cites: [`mem_a${index}`, `mem_b${index}`, `mem_c${index}`],
      })),
    };

    expect(debriefMemoryIds(decoded(many))).toHaveLength(CALL_DEBRIEF_SOURCES_MAX);
  });

  it("collects the transcript cites of the lede and the annotations in order", () => {
    expect(debriefSeqs(decoded(VENDOR.debrief))).toEqual([3, 6]);
  });
});

describe("debriefView", () => {
  it("resolves the lede, citing each source once at its first moment", () => {
    const shown = Option.getOrThrow(view());

    expect(shown.lede?.cites.seqs).toEqual([3]);
    expect(shown.lede?.cites.sources).toEqual([
      expect.objectContaining({
        key: "call:call-northwind-sep2",
        href: expect.stringContaining("segment=14"),
      }),
    ]);
    expect([...shown.annotations.keys()]).toEqual(["t0.i0", "t1.i0", "n1"]);
    expect(shown.annotations.get("t1.i0")?.[0]?.cites.sources.map(({ kind }) => kind)).toEqual([
      "call",
      "conversation",
      "decision",
    ]);
    expect(shown.annotations.get("n1")?.[0]?.cites.sources.map(({ kind }) => kind)).toEqual([
      "call",
      "connector",
    ]);
  });

  it("points each line at the recap target a quote of it links back to", () => {
    const shown = Option.getOrThrow(view());

    expect(shown.lede?.target).toStrictEqual({ _tag: "debriefLede" });
    expect(
      [...shown.annotations.values()].flatMap((lines) => lines.map(({ target }) => target)),
    ).toStrictEqual([
      { _tag: "debriefAnnotation", index: 0 },
      { _tag: "debriefAnnotation", index: 1 },
      { _tag: "debriefAnnotation", index: 2 },
    ]);
  });

  it("marks carried rows from earlier calls with their date, link and live overdue state", () => {
    const [soc2, references] = Option.getOrThrow(view()).carried;

    expect(soc2).toMatchObject({
      memoryId: "soc2",
      side: "them",
      due: "2026-09-20",
      overdue: true,
      phase: "idle",
      from: {
        kind: "call",
        href: "/circles/vendors/conversation/post-northwind/call/call-northwind-sep2/summary?source=citation&segment=31",
      },
    });
    expect(soc2?.from.label.startsWith("From ")).toBe(true);
    expect(soc2?.from.label.endsWith(" · Northwind intro")).toBe(true);
    expect(soc2?.from.description).toBe("Call · Northwind intro · 25:02");
    expect(references?.overdue).toBe(false);
  });

  it("reads each carried promise as a step, with its owner moved to the meta line", () => {
    const rows = Option.getOrThrow(view()).carried;

    expect(rows.map(({ text, owner }) => ({ text, owner }))).toEqual([
      { text: "Send the SOC 2 Type II report.", owner: "Priya Shah" },
      { text: "Share two customer references in fintech.", owner: "Northwind" },
      { text: "Send our security questionnaire.", owner: "Ada Lovelace" },
    ]);
  });

  it("computes overdue live once the due date has passed", () => {
    const lateDue = {
      ...VENDOR.debrief,
      carried: [{ ...VENDOR.debrief.carried[1], due: "2026-09-28", overdue: false }],
    };

    expect(Option.getOrThrow(view({ debrief: decoded(lateDue) })).carried[0]?.overdue).toBe(true);
  });

  it("drops a carried promise as soon as memory says it was kept", () => {
    const kept = [
      ...VENDOR.memories.filter(({ id }) => id !== "soc2"),
      debriefMemory({
        id: "soc2",
        provenance: DEBRIEF_MEMORIES.soc2.provenance,
        keptAt: SUMMARY_AT,
      }),
    ];

    expect(carriedIds({ memories: kept })).toEqual(["refs", "questionnaire"]);
  });

  it("keeps the row this viewer marked, settled as done, and hides one that no longer exists", () => {
    const kept = [
      ...VENDOR.memories.filter(({ id }) => id !== "soc2"),
      debriefMemory({
        id: "soc2",
        provenance: DEBRIEF_MEMORIES.soc2.provenance,
        keptAt: SUMMARY_AT,
      }),
    ];
    const states = new Map<string, DebriefKeepState>([
      ["soc2", "done"],
      ["refs", "gone"],
      ["questionnaire", "sending"],
    ]);
    const shown = Option.getOrThrow(view({ memories: kept, states }));

    expect(shown.carried.map(({ memoryId, phase }) => [memoryId, phase])).toEqual([
      ["soc2", "done"],
      ["questionnaire", "sending"],
    ]);
  });

  it("drops a carried row whose memory was forgotten", () => {
    expect(carriedIds({ memories: VENDOR.memories.filter(({ id }) => id !== "refs") })).toEqual([
      "soc2",
      "questionnaire",
    ]);
  });

  it("drops a line when every memory it cites is gone, and keeps one with a source left", () => {
    const shown = Option.getOrThrow(
      view({ memories: VENDOR.memories.filter(({ id }) => id !== "price22") }),
    );

    expect(shown.annotations.has("t0.i0")).toBe(false);
    expect(shown.lede?.cites.sources.map(({ href }) => href)).toEqual([
      expect.stringContaining("segment=31"),
    ]);
  });

  it("shows nothing once every line and row is gone", () => {
    expect(view({ memories: [] })).toEqual(Option.none());
  });
});

describe("sourcesReady", () => {
  it("waits for the sources unless every asked memory is already here", () => {
    const rows = [{ id: "soc2" }, { id: "refs" }];

    expect(sourcesReady({ ids: ["soc2", "refs"], complete: false, rows })).toBe(true);
    expect(sourcesReady({ ids: ["soc2", "price22"], complete: false, rows })).toBe(false);
    expect(sourcesReady({ ids: ["soc2", "price22"], complete: true, rows })).toBe(true);
    expect(sourcesReady({ ids: [], complete: false, rows: [] })).toBe(true);
  });
});
