import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryMemoryFacts, StoryReadFacts } from "#stories/write/loopTypes";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import { memoryDrafts, storyMemoryQuery } from "#stories/write/memory";
import {
  CIRCLE_GATE,
  DEFAULT_EVIDENCE,
  evidence,
  evidenceMap,
  passContext,
  utc,
} from "#stories/write/testFixtures";

const SOURCE_AT = utc("2026-10-20T09:00:00.000Z");

const source = (ref: string, gate: StoryGate | null = null): StoryReadFacts => ({
  kind: "message",
  provenance: { kind: "reply", ref, quote: null, ...(gate === null ? {} : { gate }) },
  gate,
  at: SOURCE_AT,
  authorMemberId: "member_a",
  sourceKey: "conv:post_launch",
  phase: null,
});

const memory = (scopeGate: StoryGate | null, from: Option.Option<StoryReadFacts>) =>
  ({ scopeGate, source: from }) satisfies StoryMemoryFacts;

const FACTS = HashMap.fromIterable([
  ["memory_workspace", memory(null, Option.some(source("reply_launch")))],
  ["memory_unsourced", memory(null, Option.none())],
  ["memory_circle", memory(CIRCLE_GATE, Option.some(source("reply_circle", CIRCLE_GATE)))],
  ["memory_private_source", memory(null, Option.some(source("reply_secret", CIRCLE_GATE)))],
]);

const HITS = [
  { id: "memory_workspace", text: "Ana owns the mobile launch." },
  { id: "memory_unsourced", text: "The team ships on Fridays." },
  { id: "memory_circle", text: "The private circle owns pricing." },
  { id: "memory_private_source", text: "A workspace fact learned in a private circle." },
  { id: "memory_unknown", text: "A memory whose scope isn't a story gate." },
];

describe("memoryDrafts", () => {
  it("registers only memories whose scope and source the pass covers, citing the source", () => {
    expect(
      memoryDrafts({ memories: HITS, facts: FACTS, covered: (gate) => gate === null }),
    ).toStrictEqual([{ ...source("reply_launch"), excerpt: "Ana owns the mobile launch." }]);
  });

  it("lets a pass that covers the circle cite that circle's memories", () => {
    const drafts = memoryDrafts({
      memories: HITS,
      facts: FACTS,
      covered: (gate) => gate === null || gate === CIRCLE_GATE,
    });

    expect(Array.map(drafts, ({ provenance }) => provenance.ref)).toStrictEqual([
      "reply_launch",
      "reply_circle",
      "reply_secret",
    ]);
    expect(Array.map(drafts, ({ at }) => at)).toStrictEqual([SOURCE_AT, SOURCE_AT, SOURCE_AT]);
  });
});

describe("storyMemoryQuery", () => {
  it("asks about the title and the newest evidence, never anchors", () => {
    const ctx = passContext({
      evidence: evidenceMap([
        evidence("a1", { excerpt: "An anchor already cited." }),
        evidence("e2", { excerpt: "Second newest." }),
        evidence("e1", { excerpt: "Newest." }),
        evidence("e3", { excerpt: "Third newest." }),
        evidence("e4", { excerpt: "Fourth newest." }),
      ]),
    });

    expect(storyMemoryQuery(ctx)).toBe("Mobile app Newest. Second newest. Third newest.");
  });

  it("keeps the query within the memory search limit", () => {
    const long = "word ".repeat(400);
    const ctx = passContext({ evidence: evidenceMap([evidence("e1", { excerpt: long })]) });

    expect(storyMemoryQuery(ctx).length).toBe(500);
    expect(storyMemoryQuery(passContext({ evidence: evidenceMap(DEFAULT_EVIDENCE) }))).toContain(
      "Mobile app",
    );
  });
});
