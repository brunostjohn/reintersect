import type { Node } from "@tiptap/pm/model";
import type { Projection } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option, pipe } from "effect";
import {
  bulletList,
  gated,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  storyTestSchema,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { project } from "./project.ts";
import { restoreAnchors } from "./restore.ts";

const TEAM = circleStoryGate("team1");

const schema = storyTestSchema();

const hiddenBlock = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

const hiddenInline = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

const projected = (core: Node) =>
  Either.getOrThrow(project(core, testProjectOptions(testSignature())));

const anchorId = (projection: Projection, regionKey: string) =>
  pipe(
    Array.fromIterable(projection.anchors.values()),
    Array.findFirst((anchor) => anchor.regionKey === regionKey),
    Option.map((anchor) => anchor.id),
    Option.getOrThrow,
  );

const restored = (base: Node, next: Node) => {
  const doc = restoreAnchors({ base, next, schema });

  expect(() => doc.check()).not.toThrow();

  return doc.toJSON();
};

const view = (...blocks: ReadonlyArray<StoryNodeJson>) => storyDoc("Launch", ...blocks);

const BLOCKS = projected(
  view(
    paragraph("p1", text("Public")),
    privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
    privateSection({ blockId: "s2", gate: TEAM }, paragraph("p3", text("Also secret"))),
    paragraph("p4", text("After")),
  ),
);

const FIRST_SECTION = anchorId(BLOCKS, "b:s1");

const SECOND_SECTION = anchorId(BLOCKS, "b:s2");

const INLINE = projected(
  view(
    paragraph("p1", text("Intro")),
    paragraph("p2", text("We "), gated("ship", TEAM), text(" Friday")),
    paragraph("p3", text("x"), gated("one", TEAM), text("y"), gated("two", TEAM), text("z")),
    bulletList("l1", listItem("li1", paragraph("p4", text("Item "), gated("hidden", TEAM)))),
    paragraph("p5", text("End")),
  ),
);

const SHIP = anchorId(INLINE, "i:p2:0");

const ONE = anchorId(INLINE, "i:p3:0");

const TWO = anchorId(INLINE, "i:p3:1");

const ITEM = anchorId(INLINE, "i:p4:0");

const INTRO = paragraph("p1", text("Intro"));

const SHIP_BLOCK = paragraph("p2", text("We "), hiddenInline(SHIP), text(" Friday"));

const PAIR_BLOCK = paragraph(
  "p3",
  text("x"),
  hiddenInline(ONE),
  text("y"),
  hiddenInline(TWO),
  text("z"),
);

const LIST = bulletList("l1", listItem("li1", paragraph("p4", text("Item "), hiddenInline(ITEM))));

const END = paragraph("p5", text("End"));

describe("restoreAnchors", () => {
  it("re-pins a deleted hidden block after its nearest surviving preceding sibling", () => {
    const next = view(
      paragraph("p1", text("Public")),
      paragraph(null, text("Typed")),
      hiddenBlock(SECOND_SECTION),
      paragraph("p4", text("After")),
    );

    expect(restored(BLOCKS.doc, next)).toEqual(
      view(
        paragraph("p1", text("Public")),
        hiddenBlock(FIRST_SECTION),
        paragraph(null, text("Typed")),
        hiddenBlock(SECOND_SECTION),
        paragraph("p4", text("After")),
      ).toJSON(),
    );
  });

  it("re-pins two deleted hidden blocks in their base order", () => {
    const next = view(paragraph("p1", text("Public")), paragraph("p4", text("After")));

    expect(restored(BLOCKS.doc, next)).toEqual(
      view(
        paragraph("p1", text("Public")),
        hiddenBlock(FIRST_SECTION),
        hiddenBlock(SECOND_SECTION),
        paragraph("p4", text("After")),
      ).toJSON(),
    );
  });

  it("re-pins a hidden block right after the title when no preceding sibling survives", () => {
    const next = view(hiddenBlock(SECOND_SECTION), paragraph("p4", text("After")));

    expect(restored(BLOCKS.doc, next)).toEqual(
      view(
        hiddenBlock(FIRST_SECTION),
        hiddenBlock(SECOND_SECTION),
        paragraph("p4", text("After")),
      ).toJSON(),
    );
  });

  it("re-pins a deleted inline anchor at the offset its surrounding text maps to", () => {
    const next = view(INTRO, paragraph("p2", text("Oh We  Friday")), PAIR_BLOCK, LIST, END);

    expect(restored(INLINE.doc, next)).toEqual(
      view(
        INTRO,
        paragraph("p2", text("Oh We "), hiddenInline(SHIP), text(" Friday")),
        PAIR_BLOCK,
        LIST,
        END,
      ).toJSON(),
    );
  });

  it("keeps a re-pinned inline anchor in order with the anchors beside it", () => {
    const next = view(
      INTRO,
      SHIP_BLOCK,
      paragraph("p3", text("x"), hiddenInline(ONE), text("z")),
      LIST,
      END,
    );

    expect(restored(INLINE.doc, next)).toEqual(
      view(
        INTRO,
        SHIP_BLOCK,
        paragraph("p3", text("x"), hiddenInline(ONE), hiddenInline(TWO), text("z")),
        LIST,
        END,
      ).toJSON(),
    );
  });

  it("recreates a deleted block that held an inline anchor as a stub after its sibling", () => {
    const next = view(INTRO, PAIR_BLOCK, LIST, END);

    expect(restored(INLINE.doc, next)).toEqual(
      view(INTRO, paragraph("p2", hiddenInline(SHIP)), PAIR_BLOCK, LIST, END).toJSON(),
    );
  });

  it("recreates the ancestor chain of a deleted list around its inline anchor", () => {
    const next = view(INTRO, SHIP_BLOCK, PAIR_BLOCK, END);

    expect(restored(INLINE.doc, next)).toEqual(
      view(
        INTRO,
        SHIP_BLOCK,
        PAIR_BLOCK,
        bulletList("l1", listItem("li1", paragraph("p4", hiddenInline(ITEM)))),
        END,
      ).toJSON(),
    );
  });

  it("recreates a deleted item inside the list that survives", () => {
    const next = view(
      INTRO,
      SHIP_BLOCK,
      PAIR_BLOCK,
      bulletList("l1", listItem("li9", paragraph("p9", text("Other")))),
      END,
    );

    expect(restored(INLINE.doc, next)).toEqual(
      view(
        INTRO,
        SHIP_BLOCK,
        PAIR_BLOCK,
        bulletList(
          "l1",
          listItem("li1", paragraph("p4", hiddenInline(ITEM))),
          listItem("li9", paragraph("p9", text("Other"))),
        ),
        END,
      ).toJSON(),
    );
  });

  it("moves an inline anchor that a split carried into a new block back into its base block", () => {
    const next = view(
      INTRO,
      paragraph("p2", text("We ")),
      paragraph("p9", hiddenInline(SHIP), text(" Friday")),
      PAIR_BLOCK,
      LIST,
      END,
    );

    expect(restored(INLINE.doc, next)).toEqual(
      view(
        INTRO,
        paragraph("p2", text("We "), hiddenInline(SHIP)),
        paragraph("p9", text(" Friday")),
        PAIR_BLOCK,
        LIST,
        END,
      ).toJSON(),
    );
  });

  it("returns next itself when every anchor is where base had it", () => {
    const next = view(
      INTRO,
      paragraph("p2", text("We changed "), hiddenInline(SHIP), text(" it")),
      PAIR_BLOCK,
      LIST,
      END,
    );

    expect(restoreAnchors({ base: INLINE.doc, next, schema })).toBe(next);
    expect(restoreAnchors({ base: INLINE.doc, next: INLINE.doc, schema })).toBe(INLINE.doc);
  });
});
