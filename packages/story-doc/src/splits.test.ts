import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import { bulletList, listItem, paragraph, storyDoc, testSignature, text } from "#testing/index";
import { agentWrite, blockOf, foldOptions, projected, TEAM, viewInput } from "./fold.fixtures.ts";
import { foldPass } from "./fold.ts";

const PUBLIC = testSignature();

const narrow = (blockId: string) =>
  agentWrite("gate:w1", { _tag: "gateContent", blockIds: [blockId], ranges: [], gate: TEAM });

const foldSplit = (core: Node, next: Node, blockId: string) =>
  foldPass(
    foldOptions({
      core,
      views: [viewInput({ core, signature: PUBLIC, next })],
      writes: [narrow(blockId)],
    }),
  );

const sectionGateOf = (doc: Node, blockId: string) =>
  Option.getOrNull(
    Option.map(
      Array.findFirst(doc.children, (child) =>
        Array.some(child.children, (inner) => inner.attrs.blockId === blockId),
      ),
      (section) => (section.type.name === STORY_NODE.privateSection ? section.attrs.gate : null),
    ),
  );

describe("a split folded in the same pass as a narrowing", () => {
  it("narrows the half a reader split off a story-level block", () => {
    const core = storyDoc(
      "T",
      paragraph("p1", text("First half. Second half.")),
      paragraph("p2", text("After.")),
    );
    const next = storyDoc(
      "T",
      paragraph("p1", text("First half.")),
      paragraph("p1b", text(" Second half.")),
      paragraph("p2", text("After.")),
    );
    const result = foldSplit(core, next, "p1");

    expect(result.views.get(PUBLIC.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(result.writes.get("gate:w1")).toMatchObject([{ _tag: "applied" }]);
    expect(sectionGateOf(result.core, "p1")).toBe(TEAM);
    expect(sectionGateOf(result.core, "p1b")).toBe(TEAM);
    expect(projected(result.core, PUBLIC).doc.textContent).toBe("TAfter.");
    expect(blockOf(result.core, "p2").node.textContent).toBe("After.");
  });

  it("narrows a list item a reader split off a nested block, even without a block id", () => {
    const core = storyDoc(
      "T",
      bulletList("l1", listItem("li1", paragraph("lp1", text("One two")))),
      paragraph("p2", text("After.")),
    );
    const next = storyDoc(
      "T",
      bulletList(
        "l1",
        listItem("li1", paragraph("lp1", text("One"))),
        listItem(null, paragraph(null, text(" two"))),
      ),
      paragraph("p2", text("After.")),
    );
    const result = foldSplit(core, next, "lp1");
    const list = blockOf(result.core, "l1").node;

    expect(result.writes.get("gate:w1")).toMatchObject([{ _tag: "applied" }]);
    expect(list.childCount).toBe(2);
    expect(
      Array.flatMap(list.children, (item) =>
        Array.flatMap(item.child(0).children, (run) =>
          Array.map(run.marks, (mark) => mark.attrs.gate),
        ),
      ),
    ).toEqual([TEAM, TEAM]);
    expect(projected(result.core, PUBLIC).doc.textContent).toBe("TAfter.");
  });

  it("leaves blocks that existed before the pass alone", () => {
    const core = storyDoc(
      "T",
      paragraph("p1", text("Private soon.")),
      paragraph("p2", text("Stays public.")),
    );
    const next = storyDoc(
      "T",
      paragraph("p1", text("Private soon.")),
      paragraph("p2", text("Stays public!")),
    );
    const result = foldSplit(core, next, "p1");

    expect(sectionGateOf(result.core, "p1")).toBe(TEAM);
    expect(projected(result.core, PUBLIC).doc.textContent).toBe("TStays public!");
  });
});
