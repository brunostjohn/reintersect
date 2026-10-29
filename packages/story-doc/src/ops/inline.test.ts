import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryInlinePosition, StoryPassageRange } from "./schema.ts";
import type { StorySegmentGates } from "./segments.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
  StoryNodeJsonSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node } from "@tiptap/pm/model";
import { Array, Either, FastCheck, Option, Schema } from "effect";
import { LENS_PROPERTY_OPTIONS } from "#lens.fixtures";
import { project } from "#project";
import { LENS_GATES, lensScenarioArbitrary, lensTextArbitrary } from "#testing/arbitraries";
import {
  bulletList,
  gated,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  testProjectOptions,
  text,
} from "#testing/index";
import { segmentsHash } from "./hash.ts";
import { blockIdOf, descendants, locateBlock } from "./locate.ts";
import { revertWriteOp } from "./revert.ts";
import { isFixedInline, splitSegments, visibleBlockHash } from "./segments.ts";
import { appliedOf, childIds, hashOf, nodeOf, OTHER, region, run, TEAM } from "./testFixtures.ts";

const DOC = storyDoc(
  "T",
  paragraph("p1", text("Alpha beta gamma.")),
  paragraph("p2", text("First. Second.")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("sp1", text("In team."))),
  bulletList("l1", listItem("li1", paragraph("lp1", text("Item.")))),
  paragraph("p3", text("A "), gated("b", OTHER)),
  region("r1", "now"),
);

const runs = (node: Node) =>
  Array.map(node.children, (child) => [
    child.textContent,
    Array.map(child.marks, (mark) => mark.attrs.gate ?? mark.type.name),
  ]);

interface InsertInlineOptions {
  readonly blockId: string;
  readonly at: StoryInlinePosition;
  readonly content?: Array.NonEmptyReadonlyArray<StoryNodeJson>;
}

interface GateContentOptions {
  readonly blockIds?: ReadonlyArray<string>;
  readonly ranges?: ReadonlyArray<StoryPassageRange>;
  readonly gate?: StoryGate;
}

const insertInline = ({ blockId, at, content = [text(" Secret.")] }: InsertInlineOptions) => ({
  _tag: "insertInline" as const,
  blockId,
  expectedHash: hashOf(DOC, blockId),
  at,
  content,
  gate: TEAM,
});

describe("insertInline", () => {
  it("adds gated text at the end of a block", () => {
    const { doc, results } = run({ doc: DOC, ops: [insertInline({ blockId: "p1", at: "end" })] });
    const result = appliedOf(results[0]);

    expect(runs(nodeOf(doc, "p1"))).toEqual([
      ["Alpha beta gamma.", []],
      [" Secret.", [TEAM]],
    ]);
    expect(result.inverse).toEqual([
      {
        _tag: "restoreBlock",
        blockId: "p1",
        expectedHash: hashOf(doc, "p1"),
        before: nodeOf(DOC, "p1").toJSON(),
        gate: null,
      },
    ]);
  });

  it("adds gated text at the start of a block", () => {
    const { doc } = run({
      doc: DOC,
      ops: [insertInline({ blockId: "p1", at: "start", content: [text("Note. ")] })],
    });

    expect(nodeOf(doc, "p1").textContent).toBe("Note. Alpha beta gamma.");
  });

  it("adds gated text after the anchored sentence", () => {
    const { doc } = run({
      doc: DOC,
      ops: [
        insertInline({
          blockId: "p2",
          at: { exact: "First.", prefix: "", suffix: " Second.", start: 0 },
          content: [text(" Gated.")],
        }),
      ],
    });

    expect(runs(nodeOf(doc, "p2"))).toEqual([
      ["First.", []],
      [" Gated.", [TEAM]],
      [" Second.", []],
    ]);
  });

  it("rejects an anchor that no longer resolves", () => {
    const { results } = run({
      doc: DOC,
      ops: [
        insertInline({
          blockId: "p2",
          at: { exact: "Missing", prefix: "", suffix: "", start: 0 },
        }),
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("rejects blocks without inline content", () => {
    const { results } = run({ doc: DOC, ops: [insertInline({ blockId: "l1", at: "end" })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("protects human blocks unless a member asked", () => {
    const options = { isProtected: (blockId: string) => blockId === "p1" };

    expect(
      run({ doc: DOC, ops: [insertInline({ blockId: "p1", at: "end" })], options }).results[0],
    ).toMatchObject({
      reason: "blockProtected",
    });
    expect(
      run({
        doc: DOC,
        ops: [insertInline({ blockId: "p1", at: "end" })],
        options,
        origin: { requestedByMemberId: "member1" },
      }).results[0]?._tag,
    ).toBe("applied");
  });

  it("rejects content that already carries another gate", () => {
    const { results } = run({
      doc: DOC,
      ops: [insertInline({ blockId: "p1", at: "end", content: [gated(" x", OTHER)] })],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });
});

describe("gateContent", () => {
  const gateContent = ({ blockIds = [], ranges = [], gate = TEAM }: GateContentOptions) => ({
    _tag: "gateContent" as const,
    blockIds,
    ranges,
    gate,
  });

  it("wraps a story-level block in a private section", () => {
    const { doc, results } = run({ doc: DOC, ops: [gateContent({ blockIds: ["p1"] })] });
    const section = nodeOf(doc, "new1");

    expect(section.type.name).toBe(STORY_NODE.privateSection);
    expect(section.attrs.gate).toBe(TEAM);
    expect(childIds(section)).toEqual(["p1"]);
    expect(appliedOf(results[0]).inverse).toEqual([]);
  });

  it("leaves content that already has the gate alone", () => {
    const { doc, results } = run({ doc: DOC, ops: [gateContent({ blockIds: ["s1", "sp1"] })] });

    expect(doc.eq(DOC)).toBe(true);
    expect(appliedOf(results[0])).toMatchObject({ before: [], after: [] });
  });

  it("never swaps one section gate for another", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [gateContent({ blockIds: ["s1"], gate: OTHER })],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(DOC)).toBe(true);
  });

  it("gates nested blocks with the gate mark", () => {
    const { doc } = run({ doc: DOC, ops: [gateContent({ blockIds: ["li1"] })] });

    expect(runs(nodeOf(doc, "lp1"))).toEqual([["Item.", [TEAM]]]);
  });

  it("gates an anchored range with the gate mark", () => {
    const { doc } = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "p1", exact: "beta", prefix: "Alpha ", suffix: " gamma.", start: 6 }],
        }),
      ],
    });

    expect(runs(nodeOf(doc, "p1"))).toEqual([
      ["Alpha ", []],
      ["beta", [TEAM]],
      [" gamma.", []],
    ]);
  });

  it("rejects a range already gated another way", () => {
    const { results } = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "p3", exact: "b", prefix: "", suffix: "", start: 0 }],
        }),
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("rejects region markers", () => {
    const { results } = run({ doc: DOC, ops: [gateContent({ blockIds: ["r1"] })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("applies every target or none", () => {
    const { doc, results } = run({ doc: DOC, ops: [gateContent({ blockIds: ["p1", "missing"] })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockNotFound" });
    expect(doc.eq(DOC)).toBe(true);
  });
});

describe("replaceSegments", () => {
  const SEGMENT_DOC = storyDoc(
    "T",
    paragraph(
      "q1",
      text("We ship Friday"),
      gated(" because Acme pays late", TEAM),
      text(" to the client."),
    ),
    paragraph(
      "q2",
      text("One "),
      gated("x", TEAM),
      text(" two "),
      gated("y", OTHER),
      text(" three."),
    ),
    paragraph("q3", gated("Lead.", TEAM), text(" Middle. "), gated("Tail.", OTHER)),
    paragraph("q4", text("Public. "), gated("Team only.", TEAM)),
    privateSection(
      { blockId: "s1", gate: TEAM },
      paragraph("sq1", text("Team text "), gated("other", OTHER), text(" more.")),
    ),
    region("r1", "now"),
  );

  const AUDIENCE: StorySegmentGates = { passGate: null, sectionGate: null };

  interface SegmentsOpOptions {
    readonly blockId: string;
    readonly segments: Array.NonEmptyReadonlyArray<ReadonlyArray<StoryNodeJson>>;
    readonly gates?: StorySegmentGates;
    readonly doc?: Node;
  }

  const segmentsOp = ({
    blockId,
    segments,
    gates = AUDIENCE,
    doc = SEGMENT_DOC,
  }: SegmentsOpOptions) => ({
    _tag: "replaceSegments" as const,
    blockId,
    expectedHash: visibleBlockHash(nodeOf(doc, blockId).toJSON(), gates),
    segments,
  });

  it("rewrites the text around a hidden run and keeps the run where it was", () => {
    const { doc, results } = run({
      doc: SEGMENT_DOC,
      ops: [
        segmentsOp({
          blockId: "q1",
          segments: [[text("We plan to ship Friday")], [text(" for the client.")]],
        }),
      ],
    });

    expect(runs(nodeOf(doc, "q1"))).toEqual([
      ["We plan to ship Friday", []],
      [" because Acme pays late", [TEAM]],
      [" for the client.", []],
    ]);
    expect(appliedOf(results[0]).inverse).toEqual([
      {
        _tag: "restoreBlock",
        blockId: "q1",
        expectedHash: hashOf(doc, "q1"),
        before: nodeOf(SEGMENT_DOC, "q1").toJSON(),
        gate: null,
      },
    ]);
  });

  it("rewrites around two hidden runs in order", () => {
    const { doc } = run({
      doc: SEGMENT_DOC,
      ops: [
        segmentsOp({
          blockId: "q2",
          segments: [[text("Uno ")], [text(" dos ")], [text(" tres.")]],
        }),
      ],
    });

    expect(runs(nodeOf(doc, "q2"))).toEqual([
      ["Uno ", []],
      ["x", [TEAM]],
      [" dos ", []],
      ["y", [OTHER]],
      [" tres.", []],
    ]);
  });

  it("keeps hidden runs at the start and the end of the block", () => {
    const { doc } = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q3", segments: [[], [text(" Centre. ")], []] })],
    });

    expect(runs(nodeOf(doc, "q3"))).toEqual([
      ["Lead.", [TEAM]],
      [" Centre. ", []],
      ["Tail.", [OTHER]],
    ]);
  });

  it("may remove every visible word between hidden runs", () => {
    const { doc } = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q3", segments: [[], [], []] })],
    });

    expect(runs(nodeOf(doc, "q3"))).toEqual([
      ["Lead.", [TEAM]],
      ["Tail.", [OTHER]],
    ]);
  });

  it("rejects a stale visible hash", () => {
    const { doc, results } = run({
      doc: SEGMENT_DOC,
      ops: [
        {
          ...segmentsOp({ blockId: "q1", segments: [[text("A")], [text("B")]] }),
          expectedHash: "stale",
        },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockChanged" });
    expect(doc.eq(SEGMENT_DOC)).toBe(true);
  });

  it("keeps an edit made inside a hidden run since the pass read the block", () => {
    const edited = storyDoc(
      "T",
      paragraph(
        "q1",
        text("We ship Friday"),
        gated(" since Acme pays late again", TEAM),
        text(" to the client."),
      ),
    );
    const { doc, results } = run({
      doc: edited,
      ops: [segmentsOp({ blockId: "q1", segments: [[text("We ship Monday")], [text(".")]] })],
    });

    expect(results[0]?._tag).toBe("applied");
    expect(runs(nodeOf(doc, "q1"))).toEqual([
      ["We ship Monday", []],
      [" since Acme pays late again", [TEAM]],
      [".", []],
    ]);
  });

  it("rejects a segment count that doesn't match the hidden runs", () => {
    const { results } = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q2", segments: [[text("Only one.")]] })],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("rejects new text under a gate the pass doesn't write", () => {
    const { results } = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q1", segments: [[gated("Leak", OTHER)], [text(".")]] })],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("rejects hidden anchors in the new text", () => {
    const { results } = run({
      doc: SEGMENT_DOC,
      ops: [
        segmentsOp({
          blockId: "q1",
          segments: [
            [{ type: STORY_NODE.hiddenInline, attrs: { id: "abcdefghijklmnopqrstuv" } }],
            [text(".")],
          ],
        }),
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("lets a gated pass rewrite its own runs while the shared text stays fixed", () => {
    const gates = { passGate: TEAM, sectionGate: null };
    const written = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q4", segments: [[], [gated("Team note.", TEAM)]], gates })],
      origin: { passGate: TEAM },
    });
    const ungated = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q4", segments: [[], [text("Team note.")]], gates })],
      origin: { passGate: TEAM },
    });

    expect(runs(nodeOf(written.doc, "q4"))).toEqual([
      ["Public. ", []],
      ["Team note.", [TEAM]],
    ]);
    expect(ungated.results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("treats unmarked text in the pass's own section as its own", () => {
    const gates = { passGate: TEAM, sectionGate: TEAM };
    const written = run({
      doc: SEGMENT_DOC,
      ops: [
        segmentsOp({
          blockId: "sq1",
          segments: [[text("Team words ")], [text(" again.")]],
          gates,
        }),
      ],
      origin: { passGate: TEAM },
    });
    const audience = run({
      doc: SEGMENT_DOC,
      ops: [
        segmentsOp({
          blockId: "sq1",
          segments: [[text("Team words ")], [text(" again.")]],
          gates: { passGate: null, sectionGate: TEAM },
        }),
      ],
    });

    expect(runs(nodeOf(written.doc, "sq1"))).toEqual([
      ["Team words ", []],
      ["other", [OTHER]],
      [" again.", []],
    ]);
    expect(audience.results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("rejects blocks without inline content and region markers", () => {
    const { results } = run({
      doc: SEGMENT_DOC,
      ops: [
        { _tag: "replaceSegments", blockId: "s1", expectedHash: "h", segments: [[]] },
        { _tag: "replaceSegments", blockId: "r1", expectedHash: "h", segments: [[]] },
        { _tag: "replaceSegments", blockId: "missing", expectedHash: "h", segments: [[]] },
      ],
    });

    expect(Array.map(results, (result) => result._tag === "rejected" && result.reason)).toEqual([
      "invalidContent",
      "blockProtected",
      "blockNotFound",
    ]);
  });

  it("protects human blocks unless a member asked", () => {
    const op = segmentsOp({ blockId: "q1", segments: [[text("A")], [text("B")]] });
    const options = { isProtected: (blockId: string) => blockId === "q1" };

    expect(run({ doc: SEGMENT_DOC, ops: [op], options }).results[0]).toMatchObject({
      reason: "blockProtected",
    });
    expect(
      run({ doc: SEGMENT_DOC, ops: [op], options, origin: { requestedByMemberId: "member1" } })
        .results[0]?._tag,
    ).toBe("applied");
  });

  it("undoes the rewrite back to the block it replaced", () => {
    const written = run({
      doc: SEGMENT_DOC,
      ops: [segmentsOp({ blockId: "q2", segments: [[text("Uno ")], [], [text(".")]] })],
    });
    const reverted = run({
      doc: written.doc,
      ops: [Option.getOrThrow(revertWriteOp({ writeId: "w1", results: written.results }))],
    });

    expect(written.doc.eq(SEGMENT_DOC)).toBe(false);
    expect(reverted.results[0]?._tag).toBe("applied");
    expect(reverted.doc.eq(SEGMENT_DOC)).toBe(true);
  });
});

describe("replaceSegments properties", () => {
  const PASS_GATES: Array.NonEmptyReadonlyArray<StoryGate | null> = [
    null,
    ...Array.map(LENS_GATES, ({ gate }) => gate),
  ];

  const SEGMENT_POOL = FastCheck.array(
    FastCheck.array(lensTextArbitrary, { minLength: 1, maxLength: 3 }),
    { minLength: 1, maxLength: 5 },
  );

  const textblockIds = (doc: Node) =>
    Array.filterMap(
      Array.filter(descendants(doc), (node) => node.isTextblock),
      blockIdOf,
    );

  const jsonDescendants = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> =>
    Array.flatMap(node.content ?? [], (child) => [child, ...jsonDescendants(child)]);

  const textJoined = (node: Node): Node =>
    node.isLeaf ? node : node.copy(Fragment.fromArray(Array.map(node.children, textJoined)));

  const fixedOf = (node: Node, gates: StorySegmentGates) =>
    splitSegments(node.children, (child) => isFixedInline(gates)(child.toJSON())).fixed;

  it.prop(
    "keeps every run the pass doesn't write byte-identical through any rewrite and undoes it",
    [lensScenarioArbitrary, FastCheck.nat(PASS_GATES.length - 1), SEGMENT_POOL],
    ([{ core }, passIndex, pool]) => {
      const passGate = PASS_GATES[passIndex] ?? null;

      Array.forEach(textblockIds(core), (blockId) => {
        const located = Option.getOrThrow(locateBlock(core, blockId));
        const gates = { passGate, sectionGate: located.gate };
        const marks = Array.map(
          Option.toArray(
            Option.filter(Option.fromNullable(passGate), (gate) => gate !== located.gate),
          ),
          gateMark,
        );
        const visible = located.gate === null || located.gate === passGate;
        const markable =
          Array.isEmptyReadonlyArray(marks) ||
          located.node.type.allowsMarkType(located.node.type.schema.marks[STORY_GATE_MARK]);

        if (!(visible && markable)) return;

        const before = fixedOf(located.node, gates);
        const segments = Array.map(
          splitSegments(located.node.children, (child) => isFixedInline(gates)(child.toJSON()))
            .segments,
          (_, index) =>
            Array.map(pool[index % pool.length] ?? [], (value) => text(value, ...marks)),
        );
        const written = run({
          doc: core,
          ops: [
            {
              _tag: "replaceSegments",
              blockId,
              expectedHash: visibleBlockHash(located.node.toJSON(), gates),
              segments,
            },
          ],
          origin: { passGate },
        });
        const after = nodeOf(written.doc, blockId);
        const reverted = run({
          doc: written.doc,
          ops: [Option.getOrThrow(revertWriteOp({ writeId: "w1", results: written.results }))],
        });

        expect(written.results[0]?._tag).toBe("applied");
        expect(fixedOf(after, gates)).toHaveLength(before.length);
        expect(
          Fragment.fromArray(Array.flatten(fixedOf(after, gates))).eq(
            Fragment.fromArray(Array.flatten(before)),
          ),
        ).toBe(true);
        expect(visibleBlockHash(after.toJSON(), gates)).toBe(
          segmentsHash({ block: located.node.toJSON(), segments }),
        );
        expect(textJoined(reverted.doc).eq(textJoined(core))).toBe(true);
      });
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "hashes a block the same from the core and from any projection that shows it",
    [lensScenarioArbitrary],
    ([{ core, signatures }]) => {
      Array.forEach(signatures, (signature) => {
        const projected = Schema.decodeUnknownSync(StoryNodeJsonSchema)(
          JSON.parse(
            JSON.stringify(
              Either.getOrThrow(project(core, testProjectOptions(signature))).doc.toJSON(),
            ),
          ),
        );

        Array.forEach(textblockIds(core), (blockId) => {
          const located = Option.getOrThrow(locateBlock(core, blockId));
          const shown = Array.findFirst(
            jsonDescendants(projected),
            (node) => node.attrs?.blockId === blockId,
          );

          Option.match(shown, {
            onNone: () => undefined,
            onSome: (json) =>
              Array.forEach([null, ...signature.gates], (passGate) => {
                const gates = { passGate, sectionGate: located.gate };

                expect(visibleBlockHash(json, gates)).toBe(
                  visibleBlockHash(located.node.toJSON(), gates),
                );
              }),
          });
        });
      });
    },
    LENS_PROPERTY_OPTIONS,
  );
});
