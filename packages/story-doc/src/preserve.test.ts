import { describe, expect, it } from "@effect/vitest";
import { Fragment, Slice } from "@tiptap/pm/model";
import { ReplaceStep, Transform } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { gated, paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import { PAIR, projected, schema, TEAM } from "./fold.fixtures.ts";
import { gatesMonotone, preservesHidden } from "./preserve.ts";
import { rebaseView } from "./rebase.ts";

const CORE = storyDoc(
  "Launch",
  paragraph("p1", text("Public")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
  paragraph("p3", text("We "), gated("ship", TEAM), text(" Friday")),
);

const SIGNATURE = testSignature();

const PROJECTION = projected(CORE, SIGNATURE);

const anchorFor = (regionKey: string) =>
  Option.getOrThrow(
    Array.findFirst(
      Array.fromIterable(PROJECTION.anchors.values()),
      (anchor) => anchor.regionKey === regionKey,
    ),
  );

const SECTION = anchorFor("b:s1");

const SHIP = anchorFor("i:p3:0");

const preserved = (scratch: Transform, coreTr = new Transform(CORE)) =>
  preservesHidden({ projection: PROJECTION, coreTr, scratch });

describe("preservesHidden", () => {
  it("accepts edits right next to hidden regions", () => {
    const scratch = new Transform(CORE)
      .insert(SHIP.coreTo, schema.text("X"))
      .insert(SHIP.coreFrom, schema.text("Y"))
      .insert(SECTION.coreTo, schema.nodeFromJSON(paragraph("pa", text("After"))))
      .insert(SECTION.coreFrom, schema.nodeFromJSON(paragraph("pb", text("Before"))));

    expect(preserved(scratch)).toBe(true);
  });

  it("rejects a step that edits inside a hidden section", () => {
    const scratch = new Transform(CORE).insert(SECTION.coreFrom + 2, schema.text("!"));

    expect(preserved(scratch)).toBe(false);
  });

  it("rejects deleting a hidden inline run", () => {
    expect(preserved(new Transform(CORE).delete(SHIP.coreFrom, SHIP.coreTo))).toBe(false);
  });

  it("rejects a view step that deletes an anchor once it maps into the core", () => {
    const anchor = SHIP.viewPos;
    const rebased = rebaseView({
      coreTr: new Transform(CORE),
      view: { steps: [new ReplaceStep(anchor, anchor + 1, Slice.empty)], projection: PROJECTION },
      signature: SIGNATURE,
      schema,
    });

    expect(rebased.dropped).toBe(0);
    expect(rebased.scratch.doc.textContent).not.toContain("ship");
    expect(preserved(rebased.scratch)).toBe(false);
  });

  it("refuses only the step that changes a hidden region when the rebase checks each step", () => {
    const coreTr = new Transform(CORE);
    const publicEnd = PROJECTION.doc.child(0).nodeSize + 1 + "Public".length;
    const rebased = rebaseView({
      coreTr,
      view: {
        steps: [
          new ReplaceStep(publicEnd, publicEnd, new Slice(Fragment.from(schema.text("!")), 0, 0)),
          new ReplaceStep(SHIP.viewPos + 1, SHIP.viewPos + 2, Slice.empty),
        ],
        projection: PROJECTION,
      },
      signature: SIGNATURE,
      schema,
      check: (trial) =>
        Option.liftPredicate(
          { reason: "hiddenChanged" as const },
          () => !preservesHidden({ projection: PROJECTION, coreTr, scratch: trial }),
        ),
    });

    expect({ dropped: rebased.dropped, drops: rebased.drops }).toEqual({
      dropped: 1,
      drops: [{ reason: "hiddenChanged" }],
    });
    expect(rebased.scratch.doc.textContent).toBe("LaunchPublic!SecretWe ship Friday");
    expect(preserved(rebased.scratch, coreTr)).toBe(true);
  });

  it("skips a region an earlier fold deleted", () => {
    const coreTr = new Transform(CORE).delete(SECTION.coreFrom, SECTION.coreTo);
    const scratch = new Transform(coreTr.doc).insert(1, schema.text("Z"));

    expect(preserved(scratch, coreTr)).toBe(true);
  });

  it("compares against the region as earlier folds left it", () => {
    const coreTr = new Transform(CORE).insert(SECTION.coreFrom + 2, schema.text("Top "));

    expect(preserved(new Transform(coreTr.doc), coreTr)).toBe(true);
    expect(
      preserved(
        new Transform(coreTr.doc).delete(SECTION.coreFrom + 2, SECTION.coreFrom + 6),
        coreTr,
      ),
    ).toBe(false);
  });
});

describe("gatesMonotone", () => {
  const before = storyDoc(
    "Launch",
    paragraph("p1", text("Public")),
    privateSection(
      { blockId: "s1", gate: TEAM },
      paragraph("p2", text("Secret")),
      paragraph("p3", text("More")),
    ),
    privateSection({ blockId: "s2", gate: PAIR }, paragraph("p4", text("Pair"))),
  );

  it("allows narrowing, keeping and deleting gates", () => {
    const after = storyDoc(
      "Launch",
      privateSection({ blockId: "s3", gate: TEAM }, paragraph("p1", text("Public"))),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
    );

    expect(gatesMonotone({ before, after })).toBe(true);
  });

  it("rejects lifting a block out of its section", () => {
    const after = storyDoc(
      "Launch",
      paragraph("p1", text("Public")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      paragraph("p3", text("More")),
      privateSection({ blockId: "s2", gate: PAIR }, paragraph("p4", text("Pair"))),
    );

    expect(gatesMonotone({ before, after })).toBe(false);
  });

  it("rejects moving a block into a section with another gate", () => {
    const after = storyDoc(
      "Launch",
      paragraph("p1", text("Public")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      privateSection(
        { blockId: "s2", gate: PAIR },
        paragraph("p3", text("More")),
        paragraph("p4", text("Pair")),
      ),
    );

    expect(gatesMonotone({ before, after })).toBe(false);
  });

  it("checks every occurrence of a duplicated block id", () => {
    const after = storyDoc(
      "Launch",
      paragraph("p1", text("Public")),
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("p2", text("Secret")),
        paragraph("p3", text("More")),
      ),
      paragraph("p2", text("Copy")),
      privateSection({ blockId: "s2", gate: PAIR }, paragraph("p4", text("Pair"))),
    );

    expect(gatesMonotone({ before, after })).toBe(false);
  });
});
