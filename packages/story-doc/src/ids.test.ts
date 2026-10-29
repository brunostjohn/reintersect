import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { AttrStep, Transform } from "@tiptap/pm/transform";
import { Array, Predicate } from "effect";
import {
  bulletList,
  listItem,
  paragraph,
  storyDoc,
  storyDocJson,
  storyTestSchema,
  text,
} from "#testing/index";
import { collectAnchors } from "./anchors.ts";
import {
  blockIds,
  blockOf,
  hiddenBlock,
  hiddenInline,
  region,
  schema,
  textOf,
} from "./fold.fixtures.ts";
import { normalizeCoreIds } from "./ids.ts";

const BLOCK_ANCHOR = "b".repeat(22);

const INLINE_ANCHOR = "i".repeat(22);

const idsInOrder = (node: Node): ReadonlyArray<unknown> =>
  Array.flatMap(node.children, (child) => [
    ...(Predicate.hasProperty(child.attrs, STORY_BLOCK_ID_ATTR)
      ? [child.attrs[STORY_BLOCK_ID_ATTR]]
      : []),
    ...idsInOrder(child),
  ]);

const normalizedAfter = (tr: Transform) => {
  normalizeCoreIds(tr, blockIds());
  expect(() => tr.doc.check()).not.toThrow();

  return tr;
};

const normalized = (doc: Node) => normalizedAfter(new Transform(doc));

const THREE = storyDoc(
  "Launch",
  paragraph("p1", text("One")),
  paragraph("p2", text("Two")),
  paragraph("p3", text("Three")),
);

const cutFirst = () => {
  const moved = blockOf(THREE, "p1");
  const tr = new Transform(THREE).delete(moved.pos, moved.pos + moved.node.nodeSize);

  return { moved: moved.node, tr: tr.insert(tr.doc.content.size, moved.node) };
};

describe("normalizeCoreIds", () => {
  it("fills missing ids and renames later duplicates, one attr step each", () => {
    const tr = normalized(
      storyDoc(
        "Launch",
        paragraph(null, text("Missing")),
        paragraph("a", text("First")),
        bulletList("a", listItem(null, paragraph("b", text("Item")))),
        paragraph("b", text("Duplicate")),
        region("r1", "now"),
      ),
    );

    expect(idsInOrder(tr.doc)).toEqual(["new1", "a", "new2", "new3", "b", "new4", "r1"]);
    expect(tr.steps).toHaveLength(4);
    expect(Array.every(tr.steps, (step) => step instanceof AttrStep)).toBe(true);
  });

  it("leaves a doc with unique ids untouched", () => {
    const doc = storyDoc(
      "Launch",
      paragraph("p1", text("One")),
      bulletList("l1", listItem("i1", paragraph("i1p", text("Item")))),
    );
    const tr = normalized(doc);

    expect(tr.steps).toHaveLength(0);
    expect(tr.doc).toBe(doc);
  });

  it("keeps the id on the pre-existing block and renames a copy pasted before or after it", () => {
    const copy = schema.nodeFromJSON(paragraph("p2", text("Copy")));
    const before = normalizedAfter(new Transform(THREE).insert(blockOf(THREE, "p1").pos, copy));
    const after = normalizedAfter(new Transform(THREE).insert(THREE.content.size, copy));

    expect(idsInOrder(before.doc)).toEqual(["new1", "p1", "p2", "p3"]);
    expect([textOf(before.doc, "p2"), textOf(before.doc, "new1")]).toEqual(["Two", "Copy"]);
    expect(idsInOrder(after.doc)).toEqual(["p1", "p2", "p3", "new1"]);
    expect([textOf(after.doc, "p2"), textOf(after.doc, "new1")]).toEqual(["Two", "Copy"]);
  });

  it("keeps the id through a cut-and-paste move", () => {
    const { tr } = cutFirst();

    normalizedAfter(tr);

    expect(idsInOrder(tr.doc)).toEqual(["p2", "p3", "p1"]);
    expect(tr.steps).toHaveLength(2);
  });

  it("keeps the first copy in document order when the original was deleted", () => {
    const { moved, tr } = cutFirst();
    const p2 = blockOf(tr.doc, "p2");

    normalizedAfter(tr.insert(p2.pos + p2.node.nodeSize, moved));

    expect(idsInOrder(tr.doc)).toEqual(["p2", "p1", "p3", "new1"]);
    expect(textOf(tr.doc, "new1")).toBe("One");
  });

  it("never touches anchors", () => {
    const doc = storyTestSchema().nodeFromJSON(
      storyDocJson(
        "Launch",
        paragraph(null, text("Visible"), hiddenInline(INLINE_ANCHOR)),
        hiddenBlock(BLOCK_ANCHOR),
      ),
    );
    const tr = normalized(doc);

    expect(tr.steps).toHaveLength(1);
    expect(Array.map(collectAnchors(tr.doc), ({ id }) => id)).toEqual([
      INLINE_ANCHOR,
      BLOCK_ANCHOR,
    ]);
    expect(idsInOrder(tr.doc)).toEqual(["new1"]);
  });
});
