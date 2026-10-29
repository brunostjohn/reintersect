import type { CheckViewSafeOptions } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { STORY_NODE, type StoryJsonValue } from "@reintersect/tiptap/isomorphic/story/attrs";
import { type Node, Schema } from "@tiptap/pm/model";
import { Array, Either, HashSet, Order } from "effect";
import {
  gated,
  paragraph,
  privateSection,
  storyDoc,
  storyDocJson,
  storyTestSchema,
  testAnchorId,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { checkViewSafe, storyDocGates } from "./leak.ts";
import { project } from "./project.ts";

const TEAM = circleStoryGate("team1");
const OTHER = circleStoryGate("team2");
const PAIR = pairStoryGate("alice", "bob");
const ANCHOR_ID = testAnchorId("sig")("b:s1");

const STORY_SCHEMA = storyTestSchema();

const HIDDEN_BLOCK_SPEC = STORY_SCHEMA.spec.nodes.get(STORY_NODE.hiddenBlock);

const ANCHOR_BLOCK_ID_SCHEMA = new Schema({
  topNode: STORY_SCHEMA.spec.topNode,
  nodes: STORY_SCHEMA.spec.nodes.update(STORY_NODE.hiddenBlock, {
    ...HIDDEN_BLOCK_SPEC,
    attrs: { ...HIDDEN_BLOCK_SPEC?.attrs, blockId: { default: null } },
  }),
  marks: STORY_SCHEMA.spec.marks,
});

const UNKNOWN_NODE_SCHEMA = new Schema({
  topNode: STORY_SCHEMA.spec.topNode,
  nodes: STORY_SCHEMA.spec.nodes.addToEnd("secretNote", { group: "block", content: "inline*" }),
  marks: STORY_SCHEMA.spec.marks,
});

const violation = (view: Node, options: CheckViewSafeOptions) =>
  Either.match(checkViewSafe(view, options), {
    onLeft: (left) => left.reason,
    onRight: () => "safe",
  });

describe("checkViewSafe", () => {
  it("accepts a projected view", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("We "), gated("ship", TEAM)),
      privateSection({ blockId: "s1", gate: PAIR }, paragraph("p2", text("Secret"))),
    );
    const view = Either.getOrThrow(project(core, testProjectOptions(testSignature(TEAM))));

    expect(violation(view.doc, { schema: STORY_SCHEMA, signature: testSignature(TEAM) })).toBe(
      "safe",
    );
  });

  it("rejects a gate mark the signature doesn't pass", () => {
    const view = storyDoc("Launch", paragraph("p1", text("We "), gated("ship", TEAM)));

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature(PAIR) })).toBe(
      "foreignGate",
    );
  });

  it("rejects a private section the signature doesn't pass", () => {
    const view = storyDoc(
      "Launch",
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("Secret"))),
    );

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature() })).toBe(
      "foreignGate",
    );
  });

  it("rejects a malformed gate even when it looks familiar", () => {
    const view = STORY_SCHEMA.nodeFromJSON(
      storyDocJson("Launch", paragraph("p1", text("x", { type: "gate", attrs: { gate: null } }))),
    );

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature(TEAM) })).toBe(
      "foreignGate",
    );
  });

  it("rejects an anchor with extra attrs", () => {
    const view = ANCHOR_BLOCK_ID_SCHEMA.nodeFromJSON(
      storyDocJson("Launch", {
        type: STORY_NODE.hiddenBlock,
        attrs: { id: ANCHOR_ID, blockId: "b1" },
      }),
    );

    expect(violation(view, { schema: ANCHOR_BLOCK_ID_SCHEMA, signature: testSignature() })).toBe(
      "anchorAttrs",
    );
  });

  it("rejects an anchor with a malformed id", () => {
    const view = storyDoc("Launch", { type: STORY_NODE.hiddenBlock, attrs: { id: "short" } });

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature() })).toBe(
      "anchorAttrs",
    );
  });

  it("rejects an unknown node type", () => {
    const view = UNKNOWN_NODE_SCHEMA.nodeFromJSON(
      storyDocJson("Launch", { type: "secretNote", content: [text("Hidden")] }),
    );

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature() })).toBe(
      "unknownType",
    );
  });

  it("rejects a view that fails the schema", () => {
    const view = STORY_SCHEMA.nodeFromJSON({
      type: "doc",
      content: [paragraph("p1", text("No title"))],
    });

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature() })).toBe(
      "invalidStructure",
    );
  });

  it("rejects two anchors with the same id", () => {
    const view = storyDoc(
      "Launch",
      { type: STORY_NODE.hiddenBlock, attrs: { id: ANCHOR_ID } },
      { type: STORY_NODE.hiddenBlock, attrs: { id: ANCHOR_ID } },
    );

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature() })).toBe(
      "duplicateAnchor",
    );
  });
});

describe("source gates", () => {
  const provenance = (sources: StoryJsonValue) => ({ type: "provenance", attrs: { sources } });

  const SOURCES_VIEW = storyDoc(
    "Launch",
    paragraph(
      "p1",
      text(
        "Ship ",
        provenance([{ kind: "chat_message", ref: "m1", quote: "We ship", gate: TEAM }]),
      ),
    ),
    {
      type: STORY_NODE.chart,
      attrs: {
        blockId: "ch1",
        chart: { kind: "line" },
        sources: [{ kind: "chat_message", ref: "m2", quote: null, gate: PAIR }],
      },
    },
  );

  it("rejects a provenance or chart source the signature doesn't pass", () => {
    expect(violation(SOURCES_VIEW, { schema: STORY_SCHEMA, signature: testSignature(TEAM) })).toBe(
      "foreignGate",
    );
    expect(violation(SOURCES_VIEW, { schema: STORY_SCHEMA, signature: testSignature(PAIR) })).toBe(
      "foreignGate",
    );
    expect(
      violation(SOURCES_VIEW, { schema: STORY_SCHEMA, signature: testSignature(TEAM, PAIR) }),
    ).toBe("safe");
  });

  it("rejects a provenance source list it can't read", () => {
    const view = storyDoc("Launch", paragraph("p1", text("Ship", provenance("not a list"))));

    expect(violation(view, { schema: STORY_SCHEMA, signature: testSignature(TEAM) })).toBe(
      "foreignGate",
    );
  });

  it("counts provenance and chart source gates among the gates a story uses", () => {
    const core = storyDoc(
      "Launch",
      privateSection({ blockId: "s1", gate: OTHER }, paragraph("sp1", text("x"))),
      ...Array.map(Array.drop(SOURCES_VIEW.children, 1), (child) => child.toJSON()),
    );

    expect(Array.sort(HashSet.toValues(storyDocGates(core)), Order.string)).toEqual(
      Array.sort([OTHER, PAIR, TEAM], Order.string),
    );
  });
});
