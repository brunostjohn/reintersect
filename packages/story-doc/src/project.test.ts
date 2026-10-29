import type { Node } from "@tiptap/pm/model";
import type { Signature } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate, type StoryGate } from "@reintersect/effect/schema";
import {
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryJsonValue,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either } from "effect";
import {
  BOLD,
  bulletList,
  gated,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { project } from "./project.ts";

const TEAM = circleStoryGate("team1");
const PAIR = pairStoryGate("alice", "bob");

const projected = (core: Node, signature: Signature) =>
  Either.getOrThrow(project(core, testProjectOptions(signature)));

const childTypes = (node: Node) => Array.map(node.children, (child) => child.type.name);

const anchorEntries = (core: Node, signature: Signature) =>
  Array.fromIterable(projected(core, signature).anchors.values());

const SECTION_CORE = storyDoc(
  "Launch",
  paragraph("p1", text("Public")),
  privateSection(
    { blockId: "s1", gate: TEAM },
    paragraph("p2", text("Secret")),
    paragraph("p3", text("More")),
  ),
  paragraph("p4", text("After")),
);

describe("project", () => {
  it("replaces a hidden section with one hiddenBlock", () => {
    const view = projected(SECTION_CORE, testSignature());
    const [anchor] = Array.fromIterable(view.anchors.values());

    expect(childTypes(view.doc)).toEqual([
      STORY_NODE.title,
      "paragraph",
      STORY_NODE.hiddenBlock,
      "paragraph",
    ]);
    expect(view.doc.textContent).not.toContain("Secret");
    expect(view.anchors.size).toBe(1);
    expect(anchor).toMatchObject({ kind: "block", regionKey: "b:s1" });
    expect(SECTION_CORE.nodeAt(anchor.coreFrom)?.type.name).toBe(STORY_NODE.privateSection);
    expect(anchor.coreTo - anchor.coreFrom).toBe(SECTION_CORE.child(2).nodeSize);
    expect(view.doc.nodeAt(anchor.viewPos)?.attrs).toEqual({ id: anchor.id });
  });

  it("reuses unchanged sibling subtrees", () => {
    const view = projected(SECTION_CORE, testSignature());

    expect(view.doc.child(0)).toBe(SECTION_CORE.child(0));
    expect(view.doc.child(1)).toBe(SECTION_CORE.child(1));
    expect(view.doc.child(3)).toBe(SECTION_CORE.child(3));
  });

  it("merges adjacent hidden runs with the same failing gate into one hiddenInline", () => {
    const core = storyDoc(
      "Launch",
      paragraph(
        "p1",
        text("We "),
        text("ship", gateMark(TEAM), BOLD),
        text(" Friday", gateMark(TEAM)),
        text(" now"),
      ),
    );
    const view = projected(core, testSignature());

    expect(childTypes(view.doc.child(1))).toEqual(["text", STORY_NODE.hiddenInline, "text"]);
    expect(view.doc.child(1).textContent).toBe("We  now");
    expect(Array.map(anchorEntries(core, testSignature()), (anchor) => anchor.regionKey)).toEqual([
      "i:p1:0",
    ]);
  });

  it("numbers separate hidden runs within a block", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", gated("a", TEAM), text(" and "), gated("b", PAIR)),
    );

    expect(Array.map(anchorEntries(core, testSignature()), (anchor) => anchor.regionKey)).toEqual([
      "i:p1:0",
      "i:p1:1",
    ]);
  });

  it("hides gated text inside a list item without touching the list", () => {
    const core = storyDoc(
      "Launch",
      bulletList("l1", listItem("li1", paragraph("p1", text("Ship "), gated("Friday", TEAM)))),
    );
    const view = projected(core, testSignature());

    expect(childTypes(view.doc.child(1).child(0).child(0))).toEqual([
      "text",
      STORY_NODE.hiddenInline,
    ]);
    expect(() => view.doc.check()).not.toThrow();
  });

  it("keeps a passing gate visible with its mark", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("We "), gated("ship", TEAM)),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Inside"))),
    );
    const view = projected(core, testSignature(TEAM));
    const gatedText = view.doc.child(1).child(1);

    expect(view.doc).toBe(core);
    expect(view.anchors.size).toBe(0);
    expect(gatedText.marks.map((mark) => [mark.type.name, mark.attrs.gate])).toEqual([
      [STORY_GATE_MARK, TEAM],
    ]);
    expect(view.doc.child(2).type.name).toBe(STORY_NODE.privateSection);
  });

  it("returns the core itself when nothing is gated", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("Public")),
      bulletList("l1", listItem("li1", paragraph("p2", text("Item")))),
    );
    const view = projected(core, testSignature());

    expect(view.doc).toBe(core);
    expect(view.doc.eq(core)).toBe(true);
    expect(view.anchors.size).toBe(0);
    expect(view.expansion.map(5)).toBe(5);
  });

  it("keeps anchor ids stable per signature and distinct across signatures", () => {
    const first = anchorEntries(SECTION_CORE, testSignature());
    const second = anchorEntries(SECTION_CORE, testSignature());
    const other = anchorEntries(SECTION_CORE, testSignature(PAIR));

    expect(Array.map(second, (anchor) => anchor.id)).toEqual(
      Array.map(first, (anchor) => anchor.id),
    );
    expect(Array.map(other, (anchor) => anchor.regionKey)).toEqual(
      Array.map(first, (anchor) => anchor.regionKey),
    );
    expect(other[0]?.id).not.toBe(first[0]?.id);
  });

  it("produces a view that passes check", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("Public "), gated("secret", PAIR)),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      privateSection({ blockId: "s2", gate: PAIR }, paragraph("p3", gated("Both", TEAM))),
    );
    const view = projected(core, testSignature(PAIR));

    expect(() => view.doc.check()).not.toThrow();
    expect(childTypes(view.doc)).toEqual([
      STORY_NODE.title,
      "paragraph",
      STORY_NODE.hiddenBlock,
      STORY_NODE.privateSection,
    ]);
  });

  it("falls back to a positional region key for a block without an id", () => {
    const core = storyDoc("Launch", paragraph(null, text("We "), gated("ship", TEAM)));

    expect(Array.map(anchorEntries(core, testSignature()), (anchor) => anchor.regionKey)).toEqual([
      "i@8:0",
    ]);
  });

  it("refuses a core whose hidden regions share a block id", () => {
    const core = storyDoc(
      "Launch",
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("One"))),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Two"))),
    );
    const result = project(core, testProjectOptions(testSignature()));

    expect(Either.isLeft(result) && result.left.reason).toBe("duplicateAnchor");
  });

  it("refuses a prompt carrying a gate mark, which the schema forbids", () => {
    const core = storyDoc("Launch", {
      type: STORY_NODE.agentPrompt,
      attrs: { blockId: "a1" },
      content: [text("Summarize "), gated("this", TEAM)],
    });
    const result = project(core, testProjectOptions(testSignature()));

    expect(Either.isLeft(result) && result.left.reason).toBe("invalidStructure");
  });
});

describe("project source gates", () => {
  const source = (ref: string): StoryJsonValue => ({
    kind: "chat_message",
    ref,
    quote: "Open words",
  });

  const gatedSource = (ref: string, gate: StoryGate): StoryJsonValue => ({
    kind: "chat_message",
    ref,
    quote: "Private words",
    gate,
  });

  const cited = (value: string, ...sources: ReadonlyArray<StoryJsonValue>) =>
    text(value, { type: "provenance", attrs: { sources } });

  const chart = (blockId: string, ...sources: ReadonlyArray<StoryJsonValue>): StoryNodeJson => ({
    type: STORY_NODE.chart,
    attrs: { blockId, chart: { kind: "line" }, sources },
  });

  const CITED_CORE = storyDoc(
    "Launch",
    paragraph(
      "p1",
      text("Public. "),
      cited("Ship Friday.", gatedSource("m1", TEAM)),
      text(" End."),
    ),
    paragraph("p2", cited("Open words.", source("m2"))),
    chart("ch1", gatedSource("m3", TEAM)),
    bulletList(
      "l1",
      listItem("li1", paragraph("lp1", text("Item.")), chart("ch2", gatedSource("m4", PAIR))),
    ),
    chart("ch3", source("m5")),
  );

  it("hides a cited run whose provenance quotes a source the reader can't pass", () => {
    const view = projected(CITED_CORE, testSignature());

    expect(childTypes(view.doc.child(1))).toEqual(["text", STORY_NODE.hiddenInline, "text"]);
    expect(JSON.stringify(view.doc.toJSON())).not.toContain("Private words");
    expect(view.doc.child(2).textContent).toBe("Open words.");
  });

  it("hides a top-level chart with a gated source and the top-level block around a nested one", () => {
    const view = projected(CITED_CORE, testSignature(TEAM));

    expect(childTypes(view.doc)).toEqual([
      STORY_NODE.title,
      "paragraph",
      "paragraph",
      STORY_NODE.chart,
      STORY_NODE.hiddenBlock,
      STORY_NODE.chart,
    ]);
    expect(childTypes(view.doc.child(1))).toEqual(["text", "text", "text"]);
  });

  it("shows every cited run and chart to a reader who passes their gates", () => {
    const view = projected(CITED_CORE, testSignature(TEAM, PAIR));

    expect(view.doc.eq(CITED_CORE)).toBe(true);
    expect(view.anchors.size).toBe(0);
  });
});
