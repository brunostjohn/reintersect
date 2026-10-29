import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { LocatedNode } from "./anchors.ts";
import type { Signature } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { STORY_GATE_MARK, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, Slice } from "@tiptap/pm/model";
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  DocAttrStep,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  Step,
  StepResult,
} from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import {
  BOLD,
  codeDropsGateSchema,
  gated,
  gateMark,
  paragraph,
  privateSection,
  storyDoc,
  storyTitle,
  testSignature,
  text,
} from "#testing/index";
import { blockOf, hiddenBlock, hiddenInline, PAIR, region, schema, TEAM } from "./fold.fixtures.ts";
import { guardStep } from "./guard.ts";

class UnknownStep extends Step {
  apply(doc: Node) {
    return StepResult.ok(doc);
  }

  invert() {
    return this;
  }

  map() {
    return this;
  }

  toJSON() {
    return { stepType: "unknown" };
  }
}

const CORE = storyDoc(
  "Launch",
  paragraph("p1", text("Public")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
  paragraph("p3", text("We "), text("ship", gateMark(TEAM), BOLD), text(" Friday")),
  region("r1", "now"),
  paragraph("p4", text("Break"), { type: "hardBreak", marks: [gateMark(TEAM)] }),
);

const NONE = testSignature();

const TEAM_ONLY = testSignature(TEAM);

const BOTH = testSignature(TEAM, PAIR);

const P1 = blockOf(CORE, "p1");

const S1 = blockOf(CORE, "s1");

const P3 = blockOf(CORE, "p3");

const R1 = blockOf(CORE, "r1");

const P4 = blockOf(CORE, "p4");

const SHIP_FROM = P3.pos + 1 + "We ".length;

const SHIP_TO = SHIP_FROM + "ship".length;

const HARD_BREAK = P4.pos + 1 + "Break".length;

const endOf = ({ node, pos }: LocatedNode) => pos + node.nodeSize;

const gate = (value: StoryGate) => schema.marks[STORY_GATE_MARK].create({ gate: value });

const slice = (...json: ReadonlyArray<StoryNodeJson>) =>
  new Slice(Fragment.fromArray(Array.map(json, (each) => schema.nodeFromJSON(each))), 0, 0);

const wrapper = (type: string, attrs: Record<string, unknown>) =>
  new Slice(Fragment.from(schema.nodes[type].create(attrs)), 0, 0);

const reasonOf = (step: Step, signature: Signature) =>
  Option.getOrNull(
    Option.map(guardStep(step, { signature, doc: CORE, schema }), ({ reason }) => reason),
  );

describe("guardStep", () => {
  it("drops removing a gate mark and keeps removing other marks", () => {
    expect(reasonOf(new RemoveMarkStep(SHIP_FROM, SHIP_TO, gate(TEAM)), TEAM_ONLY)).toBe(
      "gateRemoved",
    );
    expect(
      reasonOf(new RemoveMarkStep(SHIP_FROM, SHIP_TO, schema.marks.bold.create()), TEAM_ONLY),
    ).toBeNull();
  });

  it("drops adding a mark that excludes the gate over gated text", () => {
    const legacy = codeDropsGateSchema();
    const doc = legacy.nodeFromJSON(CORE.toJSON());
    const code = legacy.marks.code.create();
    const legacyReason = (step: Step) =>
      Option.getOrNull(
        Option.map(
          guardStep(step, { signature: TEAM_ONLY, doc, schema: legacy }),
          ({ reason }) => reason,
        ),
      );

    expect(legacyReason(new AddMarkStep(SHIP_FROM, SHIP_TO, code))).toBe("gateRemoved");
    expect(legacyReason(new AddMarkStep(P1.pos + 1, endOf(P1) - 1, code))).toBeNull();
  });

  it("keeps inline code added over gated text, because the story code mark carries the gate", () => {
    const code = schema.marks.code.create();

    expect(reasonOf(new AddMarkStep(SHIP_FROM, SHIP_TO, code), TEAM_ONLY)).toBeNull();
  });

  it("keeps adding an own-signature gate and drops foreign or conflicting gates", () => {
    const publicText = { from: P1.pos + 1, to: endOf(P1) - 1 };

    expect(
      reasonOf(new AddMarkStep(publicText.from, publicText.to, gate(TEAM)), TEAM_ONLY),
    ).toBeNull();
    expect(reasonOf(new AddMarkStep(publicText.from, publicText.to, gate(PAIR)), TEAM_ONLY)).toBe(
      "foreignGate",
    );
    expect(reasonOf(new AddMarkStep(SHIP_FROM, SHIP_TO, gate(PAIR)), BOTH)).toBe("gateChanged");
    expect(reasonOf(new AddMarkStep(SHIP_FROM, SHIP_TO, gate(TEAM)), TEAM_ONLY)).toBeNull();
  });

  it("drops any gate inside the title", () => {
    expect(reasonOf(new AddMarkStep(1, 7, gate(TEAM)), TEAM_ONLY)).toBe("gateInTitle");
    expect(reasonOf(new ReplaceStep(1, 1, slice(gated("x", TEAM))), TEAM_ONLY)).toBe("gateInTitle");
    expect(reasonOf(new ReplaceStep(1, 1, slice(text("x"))), TEAM_ONLY)).toBeNull();
  });

  it("drops attr changes to block ids, gates and region markers", () => {
    expect(reasonOf(new AttrStep(P1.pos, "blockId", "p9"), NONE)).toBe("idChanged");
    expect(reasonOf(new AttrStep(P1.pos, "blockId", "p1"), NONE)).toBeNull();
    expect(reasonOf(new AttrStep(S1.pos, "gate", PAIR), BOTH)).toBe("gateChanged");
    expect(reasonOf(new AttrStep(R1.pos, "kind", "history"), NONE)).toBe("regionChanged");
    expect(reasonOf(new DocAttrStep("blockId", "doc1"), NONE)).toBe("idChanged");
  });

  it("drops pasted anchors, regions, titles and foreign gates, and keeps own-gate sections", () => {
    const at = S1.pos;
    const section = (sectionGate: StoryGate) =>
      new ReplaceStep(
        at,
        at,
        slice(privateSection({ blockId: "s9", gate: sectionGate }, paragraph("p9", text("x")))),
      );

    expect(reasonOf(new ReplaceStep(at, at, slice(hiddenBlock("b".repeat(22)))), NONE)).toBe(
      "protectedInserted",
    );
    expect(
      reasonOf(new ReplaceStep(P1.pos + 3, P1.pos + 3, slice(hiddenInline("i".repeat(22)))), NONE),
    ).toBe("protectedInserted");
    expect(reasonOf(new ReplaceStep(at, at, slice(region("r2", "history"))), NONE)).toBe(
      "protectedInserted",
    );
    expect(reasonOf(new ReplaceStep(at, at, slice(storyTitle("Again"))), NONE)).toBe(
      "protectedInserted",
    );
    expect(reasonOf(section(PAIR), TEAM_ONLY)).toBe("foreignGate");
    expect(reasonOf(section(TEAM), TEAM_ONLY)).toBeNull();
    expect(
      reasonOf(new ReplaceStep(at, at, slice(paragraph("p9", gated("x", PAIR)))), TEAM_ONLY),
    ).toBe("foreignGate");
  });

  it("drops deleting a storyRegion, alone or inside a wider range", () => {
    expect(reasonOf(new ReplaceStep(R1.pos, endOf(R1), Slice.empty), NONE)).toBe("regionChanged");
    expect(reasonOf(new ReplaceStep(P3.pos, endOf(P4), Slice.empty), TEAM_ONLY)).toBe(
      "regionChanged",
    );
  });

  it("keeps deleting gated content the view can see", () => {
    expect(reasonOf(new ReplaceStep(SHIP_FROM, SHIP_TO, Slice.empty), TEAM_ONLY)).toBeNull();
    expect(reasonOf(new ReplaceStep(S1.pos, endOf(S1), Slice.empty), TEAM_ONLY)).toBeNull();
  });

  it("drops a replacement that carries gated text over without its gate", () => {
    const replaced = (...content: ReadonlyArray<StoryNodeJson>) =>
      new ReplaceStep(P3.pos, endOf(P3), slice(paragraph("p3", ...content)));

    expect(reasonOf(replaced(text("We ship Friday")), TEAM_ONLY)).toBe("gateRemoved");
    expect(reasonOf(replaced(text("We "), gated("ship", PAIR), text(" Friday")), BOTH)).toBe(
      "gateChanged",
    );
    expect(
      reasonOf(replaced(text("We "), gated("ship", TEAM), text(" Friday")), TEAM_ONLY),
    ).toBeNull();
    expect(reasonOf(replaced(text("We sail Friday")), TEAM_ONLY)).toBeNull();
  });

  it("drops re-wrapping a section with another gate and retyping with a new block id", () => {
    const rewrap = (at: LocatedNode, replacement: Slice) =>
      new ReplaceAroundStep(at.pos, endOf(at), at.pos + 1, endOf(at) - 1, replacement, 1, true);

    expect(
      reasonOf(rewrap(S1, wrapper("privateSection", { blockId: "s1", gate: PAIR })), BOTH),
    ).toBe("gateChanged");
    expect(reasonOf(rewrap(P1, wrapper("heading", { blockId: "p9", level: 2 })), NONE)).toBe(
      "idChanged",
    );
    expect(reasonOf(rewrap(P1, wrapper("heading", { blockId: "p1", level: 2 })), NONE)).toBeNull();
  });

  it("drops retyping a block to a type that can't carry the gate on its text", () => {
    const retype = (at: LocatedNode, replacement: Slice) =>
      new ReplaceAroundStep(at.pos, endOf(at), at.pos + 1, endOf(at) - 1, replacement, 1, true);

    expect(reasonOf(retype(P3, wrapper("codeBlock", { blockId: "p3" })), TEAM_ONLY)).toBe(
      "gateRemoved",
    );
    expect(reasonOf(retype(P1, wrapper("codeBlock", { blockId: "p1" })), TEAM_ONLY)).toBeNull();
    expect(
      reasonOf(retype(P3, wrapper("heading", { blockId: "p3", level: 2 })), TEAM_ONLY),
    ).toBeNull();
  });

  it("drops node mark changes that touch a gate or a region", () => {
    const bold = schema.marks.bold.create();

    expect(reasonOf(new RemoveNodeMarkStep(HARD_BREAK, gate(TEAM)), TEAM_ONLY)).toBe("gateRemoved");
    expect(reasonOf(new AddNodeMarkStep(HARD_BREAK, gate(PAIR)), BOTH)).toBe("gateChanged");
    expect(reasonOf(new AddNodeMarkStep(HARD_BREAK, bold), TEAM_ONLY)).toBeNull();
    expect(reasonOf(new AddNodeMarkStep(R1.pos, bold), NONE)).toBe("regionChanged");
  });

  it("drops step types it does not know", () => {
    expect(reasonOf(new UnknownStep(), NONE)).toBe("unsupportedStep");
  });
});
