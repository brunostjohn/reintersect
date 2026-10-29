import { describe, expect, it } from "@effect/vitest";
import { STORY_LIVE_KINDS } from "@reintersect/effect/schema";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option } from "effect";
import {
  gated,
  paragraph,
  privateSection,
  storyDoc,
  storyDocJson,
  storyTestSchema,
  text,
} from "#testing/index";
import { wrapAsPrivateSection } from "./absorb.ts";
import { blockHash } from "./hash.ts";
import {
  appliedOf,
  childIds,
  childTypes,
  idSequence,
  live,
  nodeOf,
  PAIR,
  region,
  run,
  TEAM,
} from "./testFixtures.ts";

const DOC = storyDoc("Launch", region("rNow", "now"), paragraph("p1", text("Now.")));

const EMPTY = storyTestSchema().nodeFromJSON(storyDocJson(""));

describe("setTitle", () => {
  it("sets the title text and emoji and records the previous title", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [{ _tag: "setTitle", emoji: "🚀", title: "Launch v2" }],
    });
    const title = doc.child(0);

    expect(title.textContent).toBe("Launch v2");
    expect(title.attrs.emoji).toBe("🚀");
    expect(appliedOf(results[0])).toMatchObject({
      blockIds: [],
      inverse: [
        { _tag: "restoreTitle", expectedHash: blockHash(title), emoji: null, title: "Launch" },
      ],
    });
  });

  it("clears the title", () => {
    const { doc } = run({ doc: DOC, ops: [{ _tag: "setTitle", emoji: null, title: "" }] });

    expect(doc.child(0).content.size).toBe(0);
  });

  it("needs material the whole story audience can see", () => {
    const { results } = run({
      doc: DOC,
      ops: [{ _tag: "setTitle", emoji: null, title: "Secret plan" }],
      origin: { passGate: TEAM },
      options: { passGateCovers: (gate) => gate === TEAM },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });
});

describe("initStory", () => {
  const init = {
    _tag: "initStory" as const,
    emoji: "📱",
    title: "Mobile app",
    regions: {
      now: [paragraph(null, text("Now."))],
      history: [paragraph("hh1", text("Started."))],
    },
  };

  it("lays out an empty core", () => {
    const { doc, results } = run({ doc: EMPTY, ops: [init] });

    expect(childTypes(doc)).toEqual([
      STORY_NODE.title,
      STORY_NODE.region,
      "paragraph",
      ...Array.map(STORY_LIVE_KINDS, () => STORY_NODE.live),
      STORY_NODE.region,
      "paragraph",
    ]);
    expect(doc.child(0).textContent).toBe("Mobile app");
    expect(doc.child(0).attrs.emoji).toBe("📱");
    expect(Array.map(doc.children.slice(1), (child) => child.attrs.kind ?? null)).toEqual([
      "now",
      null,
      ...STORY_LIVE_KINDS,
      "history",
      null,
    ]);
    expect(childIds(doc)).toEqual([
      null,
      "new1",
      "new2",
      ...Array.map(STORY_LIVE_KINDS, (_, index) => `new${index + 3}`),
      `new${STORY_LIVE_KINDS.length + 3}`,
      "hh1",
    ]);
    expect(appliedOf(results[0]).inverse).toEqual([]);
  });

  it("refuses a core that already has content", () => {
    const { doc, results } = run({ doc: DOC, ops: [init] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "notEmpty" });
    expect(doc.eq(DOC)).toBe(true);
  });
});

describe("absorbStory", () => {
  const SOURCE = storyDoc(
    "Source",
    region("srNow", "now"),
    paragraph("sp1", text("One.")),
    live("sl1", "people"),
    privateSection({ blockId: "ss1", gate: TEAM }, paragraph("sp2", text("Two."))),
    privateSection({ blockId: "ss2", gate: PAIR }, paragraph("sp3", text("Pair."))),
  );

  it("appends the source body under the source audience gate", () => {
    const { doc } = run({
      doc: DOC,
      ops: [{ _tag: "absorbStory", fromStoryId: "story2", gate: TEAM }],
      options: {
        absorbSource: (storyId) => Option.liftPredicate(SOURCE, () => storyId === "story2"),
      },
    });
    const absorbed = nodeOf(doc, "new1");
    const pairSection = nodeOf(doc, "ss2");

    expect(childIds(doc)).toEqual([null, "rNow", "p1", "new1", "ss2"]);
    expect(absorbed.attrs.gate).toBe(TEAM);
    expect(childIds(absorbed)).toEqual(["sp1", "sp2"]);
    expect(pairSection.attrs.gate).toBe(PAIR);
    expect(
      nodeOf(doc, "sp3")
        .child(0)
        .marks.map((mark) => mark.attrs.gate),
    ).toEqual([TEAM]);
  });

  it("appends the source body as it is when both stories share one audience", () => {
    const source = storyDoc(
      "Source",
      region("srNow", "now"),
      paragraph("sp1", text("One."), gated(" Team only.", TEAM)),
      live("sl1", "people"),
      privateSection({ blockId: "ss2", gate: PAIR }, paragraph("sp3", text("Pair."))),
    );
    const { doc, results } = run({
      doc: DOC,
      ops: [{ _tag: "absorbStory", fromStoryId: "story2", gate: null }],
      options: {
        absorbSource: (storyId) => Option.liftPredicate(source, () => storyId === "story2"),
      },
    });

    expect(results[0]?._tag).toBe("applied");
    expect(childIds(doc)).toEqual([null, "rNow", "p1", "sp1", "ss2"]);
    expect(childTypes(doc).slice(3)).toEqual(["paragraph", STORY_NODE.privateSection]);
    expect(nodeOf(doc, "ss2").attrs.gate).toBe(PAIR);
    expect(
      nodeOf(doc, "sp1")
        .child(1)
        .marks.map((mark) => mark.attrs.gate),
    ).toEqual([TEAM]);
    expect(nodeOf(doc, "sp3").child(0).marks).toEqual([]);
  });

  it("still needs the pass to cover every gate an ungated absorb carries", () => {
    const source = storyDoc("Source", paragraph("sp1", text("One."), gated(" Team only.", TEAM)));
    const { doc, results } = run({
      doc: DOC,
      ops: [{ _tag: "absorbStory", fromStoryId: "story2", gate: null }],
      options: {
        absorbSource: () => Option.some(source),
        passGateCovers: (gate) => gate === null,
      },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(DOC)).toBe(true);
  });

  it("rejects a source story that isn't there", () => {
    const { results } = run({
      doc: DOC,
      ops: [{ _tag: "absorbStory", fromStoryId: "missing", gate: TEAM }],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockNotFound" });
  });

  it("fails closed when another gate's section holds content the gate mark can't cover", () => {
    const blocks = storyDoc(
      "x",
      privateSection({ blockId: "ss3", gate: PAIR }, live("sl2", "activity")),
    ).children.slice(1);

    expect(
      Either.isLeft(
        wrapAsPrivateSection({
          schema: storyTestSchema(),
          blocks,
          gate: TEAM,
          within: () => false,
          newBlockId: idSequence(),
        }),
      ),
    ).toBe(true);
  });

  const ATOM_SOURCE = storyDoc(
    "Source",
    paragraph("sp1", text("One.")),
    privateSection(
      { blockId: "ss2", gate: PAIR },
      {
        type: STORY_NODE.messageRun,
        attrs: { blockId: "mr1", source: { kind: "circle", teamId: "team1" }, messageIds: ["c1"] },
      },
      { type: STORY_NODE.chart, attrs: { blockId: "ch1", chart: { kind: "line" }, sources: [] } },
      paragraph("sp3", text("Pair."), gated(" Team.", TEAM)),
    ),
  );

  const absorbAtoms = (covered: ReadonlyArray<string>) =>
    run({
      doc: DOC,
      ops: [{ _tag: "absorbStory", fromStoryId: "story2", gate: TEAM }],
      origin: { passGate: TEAM },
      options: {
        absorbSource: () => Option.some(ATOM_SOURCE),
        passGateCovers: (gate) => gate !== null && Array.contains(covered, gate),
      },
    });

  it("keeps a section as it is when its gate is already within the absorb gate, atoms included", () => {
    const { doc, results } = absorbAtoms([TEAM, PAIR]);

    expect(results[0]?._tag).toBe("applied");
    expect(childIds(doc)).toEqual([null, "rNow", "p1", "new1", "ss2"]);
    expect(childIds(nodeOf(doc, "new1"))).toEqual(["sp1"]);
    expect(nodeOf(doc, "ss2").attrs.gate).toBe(PAIR);
    expect(childIds(nodeOf(doc, "ss2"))).toEqual(["mr1", "ch1", "sp3"]);
    expect(nodeOf(doc, "ss2").eq(nodeOf(ATOM_SOURCE, "ss2"))).toBe(true);
  });

  it("refuses a section whose gate reaches past the absorb gate when it holds atoms", () => {
    const { doc, results } = absorbAtoms([TEAM]);

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(DOC)).toBe(true);
  });
});
