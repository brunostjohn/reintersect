import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { memberStoryGate } from "@reintersect/effect/schema";
import { Array, Order } from "effect";
import { duplicateInserts, retoldInserts } from "#stories/write/applyDedupe";
import {
  addGatedNowSentence,
  addHistory,
  block,
  chartBlock,
  evidence,
  evidenceMap,
  indexed,
  insertChart,
  insertSection,
  PAIR_GATE,
  paragraph,
  passContext,
  reviseBlock,
  rewriteNow,
  sentence,
  titleBlock,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";

const ctx = passContext({
  blocks: [
    titleBlock,
    block("h1", {
      region: "history",
      sentences: [{ text: "Oct 23, 2026: The launch moved to Friday.", cites: ["a1"] }],
    }),
    block("b1", { sentences: [{ text: "The launch moved to Friday.", cites: ["a1"] }] }),
    chartBlock("c1", { sentences: [{ text: "Story activity by week.", cites: [] }] }),
  ],
});

const repeated = (ops: ReadonlyArray<StoryOpAt>) =>
  Array.sort(Array.fromIterable(duplicateInserts(ctx, ops)), Order.number);

describe("duplicateInserts", () => {
  it("skips inserts the document already holds, whatever the case, punctuation or date lead", () => {
    expect(
      repeated(
        indexed(
          addHistory({ sentences: [sentence("the launch moved to Friday", "e1")] }),
          insertSection("b1", {
            heading: null,
            paragraphs: [paragraph(sentence("The launch moved to Friday!", "e1"))],
          }),
          insertChart("b1"),
          rewriteNow(),
        ),
      ),
    ).toStrictEqual([0, 1, 2]);
  });

  it("keeps new material and a section that only partly repeats the document", () => {
    expect(
      repeated(
        indexed(
          addHistory({ sentences: [sentence("QA signed off.", "e1")] }),
          insertSection("b1", {
            paragraphs: [
              paragraph(sentence("The launch moved to Friday.", "e1")),
              paragraph(sentence("QA signed off.", "e1")),
            ],
          }),
          insertSection("b1", { paragraphs: [] }),
          insertChart("b1", { title: sentence("Decisions by month.", "e1") }),
        ),
      ),
    ).toStrictEqual([]);
  });
});

const MEMBER_GATE = memberStoryGate("member_a");

const dm = (ref: string) => ({ kind: "dm_message" as const, ref, quote: null });

const SHARED_DM = evidenceMap([
  evidence("a1"),
  evidence("a2", { gate: PAIR_GATE, provenance: dm("dm_2") }),
  evidence("a3", { gate: PAIR_GATE, provenance: dm("dm_3") }),
  evidence("a4", { gate: MEMBER_GATE }),
  evidence("e8", { gate: PAIR_GATE, provenance: dm("dm_2") }),
  evidence("e9", { gate: MEMBER_GATE }),
]);

const sharedDmContext = (overrides: Partial<StoryPassContext> = {}) =>
  passContext({
    pass: StoryPass.Gate({ gate: MEMBER_GATE }),
    covered: (gate) => gate === null || gate === MEMBER_GATE || gate === PAIR_GATE,
    evidence: SHARED_DM,
    blocks: [
      titleBlock,
      block("b1", { sentences: [{ text: "Onboarding starts with a trial.", cites: ["a1"] }] }),
      block("s1", {
        gate: PAIR_GATE,
        kind: "privateSection",
        sentences: [
          { text: "Value comes before billing.", cites: ["a2"] },
          { text: "Kai wants three pilot teams first.", cites: ["a3"] },
        ],
      }),
      block("s2", {
        gate: MEMBER_GATE,
        kind: "privateSection",
        sentences: [{ text: "The paywall waits for the summary.", cites: ["a4"] }],
      }),
    ],
    ...overrides,
  });

const retold = (context: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.sort(Array.fromIterable(retoldInserts(context, ops)), Order.number);

describe("retoldInserts", () => {
  it("drops a gate pass insert that cites exactly what another gate's block or the shared body cites", () => {
    expect(
      retold(
        sharedDmContext(),
        indexed(
          insertSection("title", {
            paragraphs: [paragraph(sentence("Ana and Kai put value before billing.", "e8", "a3"))],
          }),
          addHistory({ sentences: [sentence("A trial comes first.", "a1")] }),
          addGatedNowSentence({ sentence: sentence("Value before billing.", "a2", "a3") }),
        ),
      ),
    ).toStrictEqual([0, 1, 2]);
  });

  it("keeps inserts with own material, a partial overlap or the pass's own gate, and block changes", () => {
    expect(
      retold(
        sharedDmContext(),
        indexed(
          insertSection("title", {
            paragraphs: [paragraph(sentence("Ana moved the paywall, as agreed.", "e9", "e8"))],
          }),
          addHistory({ sentences: [sentence("The paywall moved.", "a4")] }),
          insertSection("title", { paragraphs: [paragraph(sentence("Value first.", "a2"))] }),
          reviseBlock("s2", { paragraphs: [paragraph(sentence("A trial comes first.", "a1"))] }),
        ),
      ),
    ).toStrictEqual([]);
  });

  it("leaves the audience pass alone", () => {
    expect(
      retold(
        sharedDmContext({ pass: StoryPass.Audience() }),
        indexed(addHistory({ sentences: [sentence("A trial comes first.", "a1")] })),
      ),
    ).toStrictEqual([]);
  });
});
