import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryOpResult, StoryWriteRequest } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { PreparedWrite } from "#collab/ownership/ownerRpc";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import { runPass } from "#collab/owner/pass";
import {
  blockIds,
  childIds,
  docOf,
  insertAfter,
  P1,
  P3,
  storyOf,
} from "#collab/owner/testFixtures";
import { pendingWriteOf, UNPREPARED_WRITE } from "#collab/owner/writes";

const CIRCLE_B = circleStoryGate("circle-b");

const INSIDE_PAIR = pairStoryGate("ann", "ben");

const OUTSIDE_PAIR = pairStoryGate("ann", "zed");

const SOURCE_ID = "story-source";

const SOURCE = storyDocJson("Source", paragraph("src1", text("From the source")));

const CORE = docOf(P1, P3);

const NOTE = paragraph("n1", text("Pair note"));

interface PassWriteOptions {
  readonly passGate: StoryGate | null;
  readonly op: StoryAgentOp;
  readonly prepared: PreparedWrite;
  readonly core: Node;
}

const passWrite = ({ passGate, op, prepared, core }: PassWriteOptions) => {
  const request: StoryWriteRequest = {
    origin: {
      kind: "agent",
      writeId: "w-gate",
      passGate,
      revisionId: null,
      steerId: null,
      requestedByMemberId: null,
    },
    ops: [op],
    durability: "applied",
  };
  const result = runPass({
    story: { ...storyOf(core), writes: [pendingWriteOf({ request, prepared, core })] },
    isProtected: () => false,
    newBlockId: blockIds(),
    now: 1000,
  });

  const outcomes = Option.getOrElse(
    Option.fromNullable(result.results.get("w-gate")),
    Array.empty<StoryOpResult>,
  );

  return {
    tags: Array.map(outcomes, (outcome) =>
      outcome._tag === "applied" ? outcome._tag : outcome.reason,
    ),
    core: result.story.core,
  };
};

const covering = (...coveredGates: ReadonlyArray<StoryGate>): PreparedWrite => ({
  coveredGates,
  sources: [],
});

const absorb = (gate: StoryGate | null): StoryAgentOp => ({
  _tag: "absorbStory",
  fromStoryId: SOURCE_ID,
  gate,
});

describe("pendingWriteOf write gate", () => {
  it("allows content gated to a gate the resolver proved is covered by the pass gate", () => {
    const { tags } = passWrite({
      passGate: CIRCLE_B,
      op: insertAfter({ after: "p1", block: NOTE, gate: INSIDE_PAIR }),
      prepared: covering(INSIDE_PAIR),
      core: CORE,
    });

    expect(tags).toEqual(["applied"]);
  });

  it("refuses a gate the resolver didn't cover", () => {
    const { tags, core } = passWrite({
      passGate: CIRCLE_B,
      op: insertAfter({ after: "p1", block: NOTE, gate: OUTSIDE_PAIR }),
      prepared: covering(INSIDE_PAIR),
      core: CORE,
    });

    expect(tags).toEqual(["gateViolation"]);
    expect(core.eq(CORE)).toBe(true);
  });

  it("refuses ungated content in a gated pass", () => {
    const { tags } = passWrite({
      passGate: CIRCLE_B,
      op: insertAfter({ after: "p1", block: NOTE, gate: null }),
      prepared: covering(INSIDE_PAIR),
      core: CORE,
    });

    expect(tags).toEqual(["gateViolation"]);
  });

  it("allows content gated exactly as the pass without a lookup", () => {
    const { tags } = passWrite({
      passGate: CIRCLE_B,
      op: insertAfter({ after: "p1", block: NOTE, gate: CIRCLE_B }),
      prepared: UNPREPARED_WRITE,
      core: CORE,
    });

    expect(tags).toEqual(["applied"]);
  });

  it("allows anything in a pass without a gate", () => {
    const { tags } = passWrite({
      passGate: null,
      op: insertAfter({ after: "p1", block: NOTE, gate: OUTSIDE_PAIR }),
      prepared: UNPREPARED_WRITE,
      core: CORE,
    });

    expect(tags).toEqual(["applied"]);
  });
});

describe("pendingWriteOf absorb sources", () => {
  it("appends a prefetched source's blocks to the destination", () => {
    const { tags, core } = passWrite({
      passGate: null,
      op: absorb(null),
      prepared: {
        coveredGates: [],
        sources: [{ storyId: SOURCE_ID, doc: SOURCE }],
      },
      core: CORE,
    });

    expect(tags).toEqual(["applied"]);
    expect(childIds(core)).toEqual([null, "p1", "p3", "src1"]);
  });

  it("wraps a gated source in a private section the pass gate covers", () => {
    const { tags, core } = passWrite({
      passGate: CIRCLE_B,
      op: absorb(CIRCLE_B),
      prepared: {
        coveredGates: [],
        sources: [{ storyId: SOURCE_ID, doc: SOURCE }],
      },
      core: CORE,
    });

    expect(tags).toEqual(["applied"]);
    expect(core.lastChild?.type.name).toBe(STORY_NODE.privateSection);
    expect(core.lastChild?.attrs.gate).toBe(CIRCLE_B);
    expect(core.lastChild?.textContent).toBe("From the source");
  });

  it("changes nothing when the destination already holds the source's blocks", () => {
    const absorbed = docOf(P1, P3, paragraph("src1", text("From the source")));
    const { tags, core } = passWrite({
      passGate: null,
      op: absorb(null),
      prepared: {
        coveredGates: [],
        sources: [{ storyId: SOURCE_ID, doc: SOURCE }],
      },
      core: absorbed,
    });

    expect(tags).toEqual(["applied"]);
    expect(core.eq(absorbed)).toBe(true);
  });

  it("ignores structure blocks the absorb never copies when checking for an earlier absorb", () => {
    const region = { type: STORY_NODE.region, attrs: { blockId: "r-now", kind: "now" } };
    const { tags, core } = passWrite({
      passGate: null,
      op: absorb(null),
      prepared: {
        coveredGates: [],
        sources: [
          {
            storyId: SOURCE_ID,
            doc: storyDocJson("Source", region, paragraph("src1", text("From the source"))),
          },
        ],
      },
      core: docOf(region, P1, P3),
    });

    expect(tags).toEqual(["applied"]);
    expect(childIds(core)).toEqual([null, "r-now", "p1", "p3", "src1"]);
  });

  it("rejects an absorb whose source wasn't prefetched", () => {
    const { tags } = passWrite({
      passGate: null,
      op: absorb(null),
      prepared: UNPREPARED_WRITE,
      core: CORE,
    });

    expect(tags).toEqual(["blockNotFound"]);
  });
});
