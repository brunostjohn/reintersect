import { describe, expect, it } from "@effect/vitest";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, Slice } from "@tiptap/pm/model";
import { ReplaceStep, type Step, Transform } from "@tiptap/pm/transform";
import { paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import { blockOf, PAIR, projected, schema, TEAM, textOf } from "./fold.fixtures.ts";
import { rebaseView } from "./rebase.ts";

const CORE = storyDoc(
  "Launch",
  paragraph("p1", text("Public")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
  paragraph("p4", text("End")),
);

const SIGNATURE = testSignature();

const PROJECTION = projected(CORE, SIGNATURE);

const VIEW = PROJECTION.doc;

const VIEW_P1 = blockOf(VIEW, "p1");

const END = blockOf(VIEW, "p4").pos + 1 + "End".length;

const rebased = (steps: ReadonlyArray<Step>, coreTr = new Transform(CORE)) =>
  rebaseView({ coreTr, view: { steps, projection: PROJECTION }, signature: SIGNATURE, schema });

describe("rebaseView", () => {
  it("leaves the core alone when the view has no steps", () => {
    const { scratch, dropped, drops } = rebased([]);

    expect({ dropped, drops }).toEqual({ dropped: 0, drops: [] });
    expect(scratch.doc).toBe(CORE);
  });

  it("lands a view edit after a hidden section at the same spot in the core", () => {
    const view = new Transform(VIEW).insert(END, schema.text("!"));
    const { scratch, dropped, drops } = rebased(view.steps);

    expect({ dropped, drops }).toEqual({ dropped: 0, drops: [] });
    expect(textOf(scratch.doc, "p4")).toBe("End!");
    expect(blockOf(scratch.doc, "s1").node.eq(blockOf(CORE, "s1").node)).toBe(true);
  });

  it("recovers positions inside text an earlier view step inserted", () => {
    const view = new Transform(VIEW).insert(END, schema.text("abc")).delete(END + 1, END + 2);
    const coreTr = new Transform(CORE).insert(blockOf(CORE, "p1").pos + 1, schema.text("Z"));
    const { scratch, dropped } = rebased(view.steps, coreTr);

    expect(dropped).toBe(0);
    expect(textOf(scratch.doc, "p1")).toBe("ZPublic");
    expect(textOf(scratch.doc, "p4")).toBe("Endac");
  });

  it("drops a guarded step with its reason and keeps the rest", () => {
    const view = new Transform(VIEW)
      .addMark(
        VIEW_P1.pos + 1,
        VIEW_P1.pos + VIEW_P1.node.nodeSize - 1,
        schema.marks[STORY_GATE_MARK].create({ gate: PAIR }),
      )
      .insert(END, schema.text("!"));
    const { scratch, dropped, drops } = rebased(view.steps);

    expect({ dropped, drops }).toEqual({ dropped: 1, drops: [{ reason: "foreignGate" }] });
    expect(blockOf(scratch.doc, "p1").node.eq(blockOf(CORE, "p1").node)).toBe(true);
    expect(textOf(scratch.doc, "p4")).toBe("End!");
  });

  it("counts a step that no longer applies, without a guard reason", () => {
    const misplaced = new ReplaceStep(
      VIEW_P1.pos + 2,
      VIEW_P1.pos + 2,
      new Slice(Fragment.from(schema.nodeFromJSON(paragraph("px", text("x")))), 0, 0),
    );
    const { scratch, dropped, drops } = rebased([misplaced]);

    expect({ dropped, drops, changed: scratch.docChanged }).toEqual({
      dropped: 1,
      drops: [],
      changed: false,
    });
  });
});
