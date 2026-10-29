import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option, pipe } from "effect";
import {
  BOLD,
  gated,
  paragraph,
  privateSection,
  storyDoc,
  storyTestSchema,
  storyTitle,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { normalizeView } from "./normalize.ts";
import { project } from "./project.ts";
import { recreateSteps } from "./recreate.ts";

const TEAM = circleStoryGate("team1");

const PAIR = pairStoryGate("alice", "bob");

const FORGED_ID = "forgedforgedforgedforg";

const schema = storyTestSchema();

const hiddenBlock = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

const hiddenInline = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

const view = (...blocks: ReadonlyArray<StoryNodeJson>) => storyDoc("Launch", ...blocks);

const PROJECTION = Either.getOrThrow(
  project(
    view(
      paragraph("p1", text("Public")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      paragraph("p5", text("Hello")),
      paragraph("p3", text("We "), gated("ship", TEAM), text(" Friday")),
      privateSection({ blockId: "s2", gate: PAIR }, paragraph("p4", text("Other"))),
    ),
    testProjectOptions(testSignature()),
  ),
);

const BASE = PROJECTION.doc;

const anchorId = (regionKey: string) =>
  pipe(
    Array.fromIterable(PROJECTION.anchors.values()),
    Array.findFirst((anchor) => anchor.regionKey === regionKey),
    Option.map((anchor) => anchor.id),
    Option.getOrThrow,
  );

const FIRST_SECTION = anchorId("b:s1");

const SECOND_SECTION = anchorId("b:s2");

const SHIP = anchorId("i:p3:0");

const PUBLIC = paragraph("p1", text("Public"));

const HELLO = paragraph("p5", text("Hello"));

const SHIP_BLOCK = paragraph("p3", text("We "), hiddenInline(SHIP), text(" Friday"));

const normalized = (next: Node) =>
  normalizeView({ base: BASE, next, projection: PROJECTION, schema });

const normalizedDoc = (next: Node) => {
  const doc = Either.getOrThrow(normalized(next));

  expect(() => doc.check()).not.toThrow();

  return doc;
};

const rejection = (next: Node) =>
  Either.match(normalized(next), { onLeft: ({ reason }) => reason, onRight: () => "normalized" });

describe("normalizeView", () => {
  it("returns an equal doc for a no-op edit", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      HELLO,
      SHIP_BLOCK,
      hiddenBlock(SECOND_SECTION),
    );

    expect(next.eq(BASE)).toBe(true);
    expect(normalizedDoc(next).eq(BASE)).toBe(true);
    expect(normalizedDoc(BASE)).toBe(BASE);
  });

  it("strips forged block and inline anchors", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FORGED_ID),
      hiddenBlock(FIRST_SECTION),
      HELLO,
      paragraph("p3", text("We "), hiddenInline(SHIP), hiddenInline(FORGED_ID), text(" Friday")),
      hiddenBlock(SECOND_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(BASE.toJSON());
  });

  it("strips the second occurrence of a duplicated anchor id", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      hiddenBlock(FIRST_SECTION),
      HELLO,
      paragraph("p3", text("We "), hiddenInline(SHIP), hiddenInline(SHIP), text(" Friday")),
      hiddenBlock(SECOND_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(BASE.toJSON());
  });

  it("strips an anchor pasted as the other kind and pins the real one back", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      hiddenBlock(SHIP),
      HELLO,
      paragraph("p3", text("We  Friday")),
      hiddenBlock(SECOND_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(BASE.toJSON());
  });

  it("clears a duplicate blockId on its second occurrence only", () => {
    const next = view(
      PUBLIC,
      paragraph("p1", text("Copy")),
      hiddenBlock(FIRST_SECTION),
      HELLO,
      SHIP_BLOCK,
      hiddenBlock(SECOND_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(
      view(
        PUBLIC,
        paragraph(null, text("Copy")),
        hiddenBlock(FIRST_SECTION),
        HELLO,
        SHIP_BLOCK,
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
  });

  it("pins a deleted hidden block back after its surviving sibling", () => {
    const next = view(PUBLIC, HELLO, SHIP_BLOCK, hiddenBlock(SECOND_SECTION));

    expect(normalizedDoc(next).toJSON()).toEqual(BASE.toJSON());
  });

  it("pins anchors the client reordered back in core order", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(SECOND_SECTION),
      HELLO,
      SHIP_BLOCK,
      hiddenBlock(FIRST_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(BASE.toJSON());
  });

  it("pins a hidden block restored behind the paragraph holding an inline anchor", () => {
    const next = view(
      paragraph("p1", text("Public notes")),
      HELLO,
      SHIP_BLOCK,
      hiddenBlock(FIRST_SECTION),
      hiddenBlock(SECOND_SECTION),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(
      view(
        paragraph("p1", text("Public notes")),
        hiddenBlock(FIRST_SECTION),
        HELLO,
        SHIP_BLOCK,
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
  });

  it("keeps the edits around anchors a client re-inserted in reverse at one spot", () => {
    const next = view(
      paragraph("p1", text("Public notes")),
      paragraph("n1", hiddenInline(SHIP)),
      hiddenBlock(SECOND_SECTION),
      hiddenBlock(FIRST_SECTION),
      HELLO,
      paragraph("p3", text("We  Friday")),
    );

    expect(normalizedDoc(next).toJSON()).toEqual(
      view(
        paragraph("p1", text("Public notes")),
        hiddenBlock(FIRST_SECTION),
        paragraph("n1"),
        HELLO,
        SHIP_BLOCK,
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
  });

  it("puts inline anchors the client swapped inside one paragraph back in order", () => {
    const projection = Either.getOrThrow(
      project(
        view(
          PUBLIC,
          paragraph("p3", text("We "), gated("ship", TEAM), text(" on "), gated("Friday", PAIR)),
        ),
        testProjectOptions(testSignature()),
      ),
    );
    const [first, second] = Array.map(Array.fromIterable(projection.anchors.values()), ({ id }) =>
      hiddenInline(id),
    );
    const next = view(PUBLIC, paragraph("p3", text("We "), second, text(" on "), first));
    const normalizedSwap = normalizeView({ base: projection.doc, next, projection, schema });

    expect(Either.getOrThrow(normalizedSwap).eq(projection.doc)).toBe(true);
  });

  it("rejects the view when a missing anchor's block can no longer hold it", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      HELLO,
      { type: "codeBlock", attrs: { blockId: "p3" }, content: [text("We  Friday")] },
      hiddenBlock(SECOND_SECTION),
    );

    expect(rejection(next)).toBe("anchorOrder");
  });

  it("rejects a structurally invalid view", () => {
    const next = schema.nodeFromJSON({ type: "doc", content: [PUBLIC, storyTitle("Launch")] });

    expect(rejection(next)).toBe("invalidStructure");
  });

  it("drops marks a bold across a hidden run put on its anchor", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      HELLO,
      paragraph(
        "p3",
        text("We ", BOLD),
        { ...hiddenInline(SHIP), marks: [BOLD] },
        text(" Friday", BOLD),
      ),
      hiddenBlock(SECOND_SECTION),
    );
    const doc = normalizedDoc(next);
    const { exact, skipped } = recreateSteps(BASE, doc, { schema });

    expect(doc.toJSON()).toEqual(
      view(
        PUBLIC,
        hiddenBlock(FIRST_SECTION),
        HELLO,
        paragraph("p3", text("We ", BOLD), hiddenInline(SHIP), text(" Friday", BOLD)),
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
    expect({ exact, skipped }).toEqual({ exact: true, skipped: 0 });
  });

  it("keeps the hidden run in the first half when Enter splits its paragraph", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      HELLO,
      paragraph("p3", text("We ")),
      paragraph("p9", hiddenInline(SHIP), text(" Friday")),
      hiddenBlock(SECOND_SECTION),
    );
    const doc = normalizedDoc(next);
    const { exact, skipped } = recreateSteps(BASE, doc, { schema });

    expect(doc.toJSON()).toEqual(
      view(
        PUBLIC,
        hiddenBlock(FIRST_SECTION),
        HELLO,
        paragraph("p3", text("We "), hiddenInline(SHIP)),
        paragraph("p9", text(" Friday")),
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
    expect({ exact, skipped }).toEqual({ exact: true, skipped: 0 });
  });

  it("leaves a stub behind when a join carries the hidden run into the previous block", () => {
    const next = view(
      PUBLIC,
      hiddenBlock(FIRST_SECTION),
      paragraph("p5", text("HelloWe "), hiddenInline(SHIP), text(" Friday")),
      hiddenBlock(SECOND_SECTION),
    );
    const doc = normalizedDoc(next);
    const { exact, skipped } = recreateSteps(BASE, doc, { schema });

    expect(doc.toJSON()).toEqual(
      view(
        PUBLIC,
        hiddenBlock(FIRST_SECTION),
        paragraph("p5", text("HelloWe  Friday")),
        paragraph("p3", hiddenInline(SHIP)),
        hiddenBlock(SECOND_SECTION),
      ).toJSON(),
    );
    expect({ exact, skipped }).toEqual({ exact: true, skipped: 0 });
  });
});
