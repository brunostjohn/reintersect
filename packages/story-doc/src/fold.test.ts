import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryAgentOp } from "#ops/index";
import type { FoldViewInput } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  BOLD,
  bulletList,
  gated,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  testSignature,
  text,
} from "#testing/index";
import {
  agentWrite,
  anchorIdOf,
  blockOf,
  childIds,
  docJson,
  foldOptions,
  hiddenBlock,
  hiddenInline,
  nodeJson,
  normalizedNext,
  PAIR,
  projected,
  schema,
  TEAM,
  textOf,
  viewInput,
} from "./fold.fixtures.ts";
import { foldPass } from "./fold.ts";

const cell = (blockId: string, ...content: ReadonlyArray<StoryNodeJson>) => ({
  type: "tableCell",
  attrs: { blockId },
  content,
});

const row = (blockId: string, ...cells: ReadonlyArray<StoryNodeJson>) => ({
  type: "tableRow",
  attrs: { blockId },
  content: cells,
});

const table = (blockId: string, ...rows: ReadonlyArray<StoryNodeJson>) => ({
  type: "table",
  attrs: { blockId },
  content: rows,
});

const P1 = paragraph("p1", text("Public"));

const SECTION = privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret")));

const P3 = paragraph("p3", text("We "), text("ship", gateMark(TEAM), BOLD), text(" Friday"));

const P4 = paragraph("p4", text("Later"));

const LIST = bulletList(
  "l1",
  listItem("i1", paragraph("i1p", text("one"))),
  listItem("i2", paragraph("i2p", text("two"))),
);

const TABLE = table(
  "t1",
  row("r1", cell("c1", paragraph("c1p", text("a"))), cell("c2", paragraph("c2p", text("b")))),
);

const CORE = storyDoc("Launch", P1, SECTION, P3, P4, LIST, TABLE);

const PUBLIC = testSignature();

const TEAM_SIGNATURE = testSignature(TEAM);

const PUBLIC_PROJECTION = projected(CORE, PUBLIC);

const SECTION_ANCHOR = hiddenBlock(anchorIdOf(PUBLIC_PROJECTION, "b:s1"));

const SHIP_ANCHOR = hiddenInline(anchorIdOf(PUBLIC_PROJECTION, "i:p3:0"));

const P3_VIEW = paragraph("p3", text("We "), SHIP_ANCHOR, text(" Friday"));

const publicView = (...blocks: ReadonlyArray<StoryNodeJson>) =>
  viewInput({ core: CORE, signature: PUBLIC, next: storyDoc("Launch", ...blocks) });

const teamView = (...blocks: ReadonlyArray<StoryNodeJson>) =>
  viewInput({ core: CORE, signature: TEAM_SIGNATURE, next: storyDoc("Launch", ...blocks) });

const fold = (...views: ReadonlyArray<FoldViewInput>) =>
  foldPass(foldOptions({ core: CORE, views }));

const SINGLE_EDITS = [
  {
    name: "text",
    blocks: [paragraph("p1", text("Public notes")), SECTION_ANCHOR, P3_VIEW, P4, LIST, TABLE],
  },
  {
    name: "mark",
    blocks: [
      paragraph("p1", text("Public", BOLD)),
      SECTION_ANCHOR,
      paragraph("p3", text("We ", BOLD), SHIP_ANCHOR, text(" Friday")),
      P4,
      LIST,
      TABLE,
    ],
  },
  {
    name: "block insert",
    blocks: [P1, paragraph("p9", text("Inserted")), SECTION_ANCHOR, P3_VIEW, P4, LIST, TABLE],
  },
  { name: "block delete", blocks: [P1, SECTION_ANCHOR, P3_VIEW, LIST, TABLE] },
  { name: "block move", blocks: [P4, P1, SECTION_ANCHOR, P3_VIEW, LIST, TABLE] },
  {
    name: "list",
    blocks: [
      P1,
      SECTION_ANCHOR,
      P3_VIEW,
      P4,
      bulletList(
        "l1",
        listItem("i1", paragraph("i1p", text("one"))),
        listItem("i2", paragraph("i2p", text("two!"))),
        listItem("i3", paragraph("i3p", text("three"))),
      ),
      TABLE,
    ],
  },
  {
    name: "table",
    blocks: [
      P1,
      SECTION_ANCHOR,
      P3_VIEW,
      P4,
      LIST,
      table(
        "t1",
        row(
          "r1",
          cell("c1", paragraph("c1p", text("alpha"))),
          cell("c2", paragraph("c2p", text("b"))),
        ),
        row("r2", cell("c3", paragraph("c3p", text("c"))), cell("c4", paragraph("c4p", text("d")))),
      ),
    ],
  },
];

const insertAfter = (after: string, block: StoryNodeJson): StoryAgentOp => ({
  _tag: "insertBlocks",
  after: { blockId: after },
  blocks: [block],
  gate: null,
});

const WRITE_CORE = storyDoc(
  "Launch",
  paragraph("p1", text("One")),
  paragraph("p2", text("Two")),
  paragraph("p3", text("Three")),
);

const FIRST_WRITE = agentWrite("w1", insertAfter("p1", paragraph("a1", text("Agent one"))));

const SECOND_WRITE = agentWrite("w2", insertAfter("a1", paragraph("a2", text("Agent two"))));

describe("foldPass", () => {
  it("leaves the core unchanged when no view edited anything", () => {
    const result = fold(publicView(P1, SECTION_ANCHOR, P3_VIEW, P4, LIST, TABLE));

    expect(result.changed).toBe(false);
    expect(result.core).toBe(CORE);
    expect(result.views.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect(result.writes.size).toBe(0);
  });

  Array.forEach(SINGLE_EDITS, ({ name, blocks }) =>
    it(`folds a ${name} edit so the re-projection equals the normalized view`, () => {
      const view = publicView(...blocks);
      const result = fold(view);

      expect(result.views.get(PUBLIC.sigHash)).toEqual({
        _tag: "folded",
        dropped: 0,
        exact: true,
        drops: [],
      });
      expect(() => result.core.check()).not.toThrow();
      expect(docJson(projected(result.core, PUBLIC).doc)).toEqual(docJson(normalizedNext(view)));
      expect(blockOf(result.core, "s1").node.eq(blockOf(CORE, "s1").node)).toBe(true);
      expect(result.core.textContent).toContain("ship");
    }),
  );

  it("keeps unique canaries from two dirty views in one pass", () => {
    const result = fold(
      teamView(
        P1,
        privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret BBB"))),
        P3,
        paragraph("p4", text("Later CCC")),
        LIST,
        TABLE,
      ),
      publicView(paragraph("p1", text("Public AAA")), SECTION_ANCHOR, P3_VIEW, P4, LIST, TABLE),
    );

    expect(result.views.get(PUBLIC.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(result.views.get(TEAM_SIGNATURE.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(() => result.core.check()).not.toThrow();
    expect(Array.map(["p1", "p2", "p4"], (blockId) => textOf(result.core, blockId))).toEqual([
      "Public AAA",
      "Secret BBB",
      "Later CCC",
    ]);
    expect(projected(result.core, PUBLIC).doc.textContent).not.toContain("BBB");
  });

  it("never moves or alters gated text when a view without the gate types next to it", () => {
    const result = fold(
      publicView(
        P1,
        SECTION_ANCHOR,
        paragraph("p3", text("We X"), SHIP_ANCHOR, text("Y Friday")),
        P4,
        LIST,
        TABLE,
      ),
    );

    expect(result.views.get(PUBLIC.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(docJson(blockOf(result.core, "p3").node)).toEqual(
      nodeJson(paragraph("p3", text("We X"), text("ship", gateMark(TEAM), BOLD), text("Y Friday"))),
    );
  });

  it("keeps the gate when a view clears formatting over gated text", () => {
    const result = fold(
      teamView(P1, SECTION, paragraph("p3", text("We ship Friday")), P4, LIST, TABLE),
    );

    expect(result.views.get(TEAM_SIGNATURE.sigHash)).toEqual({
      _tag: "folded",
      dropped: 1,
      exact: true,
      drops: [{ reason: "gateRemoved" }],
    });
    expect(docJson(blockOf(result.core, "p3").node)).toEqual(
      nodeJson(paragraph("p3", text("We "), gated("ship", TEAM), text(" Friday"))),
    );
  });

  it("refuses only the steps that lift or unwrap blocks out of a privateSection", () => {
    const sectionCore = storyDoc(
      "Launch",
      P1,
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("p2", text("Secret")),
        paragraph("p2b", text("More")),
      ),
    );
    const folded = (...blocks: ReadonlyArray<StoryNodeJson>) =>
      foldPass(
        foldOptions({
          core: sectionCore,
          views: [
            viewInput({
              core: sectionCore,
              signature: TEAM_SIGNATURE,
              next: storyDoc("Launch", ...blocks),
            }),
          ],
        }),
      );
    const lifted = folded(
      P1,
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      paragraph("p2b", text("More")),
    );
    const unwrapped = folded(P1, {
      type: "blockquote",
      attrs: { blockId: "s1" },
      content: [paragraph("p2", text("Secret")), paragraph("p2b", text("More"))],
    });

    const liftedAndTyped = folded(
      paragraph("p1", text("Public notes")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("Secret"))),
      paragraph("p2b", text("More")),
    );
    const widened = (count: number) => ({
      _tag: "folded",
      dropped: count,
      exact: true,
      drops: Array.makeBy(count, () => ({ reason: "gateWidened" })),
    });

    expect(lifted.views.get(TEAM_SIGNATURE.sigHash)).toEqual(widened(2));
    expect(unwrapped.views.get(TEAM_SIGNATURE.sigHash)).toEqual(widened(1));
    Array.forEach([lifted, unwrapped], (result) => {
      expect(result.changed).toBe(false);
      expect(result.core).toBe(sectionCore);
    });
    expect(liftedAndTyped.views.get(TEAM_SIGNATURE.sigHash)).toEqual(widened(2));
    expect(docJson(liftedAndTyped.core)).toEqual(
      docJson(
        storyDoc(
          "Launch",
          paragraph("p1", text("Public notes")),
          privateSection(
            { blockId: "s1", gate: TEAM },
            paragraph("p2", text("Secret")),
            paragraph("p2b", text("More")),
          ),
        ),
      ),
    );
  });

  it("drops only a pasted copy of a hidden block it can't remove and keeps the view's typing", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p0", text("ab")),
      privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("X"))),
    );
    const anchor = hiddenBlock(anchorIdOf(projected(core, PUBLIC), "b:s1"));
    const result = foldPass(
      foldOptions({
        core,
        views: [
          viewInput({
            core,
            signature: PUBLIC,
            next: storyDoc(
              "Launch",
              paragraph("p0", text("abc")),
              anchor,
              bulletList("l9", listItem("i9", paragraph("p1", text("forged")))),
            ),
          }),
        ],
      }),
    );

    expect(result.views.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 1,
      exact: true,
      drops: [{ reason: "duplicateBlock" }],
    });
    expect(docJson(result.core)).toEqual(
      docJson(
        storyDoc(
          "Launch",
          paragraph("p0", text("abc")),
          privateSection({ blockId: "s1", gate: TEAM }, paragraph("p1", text("X"))),
        ),
      ),
    );
  });

  it("drops a pasted privateSection with a foreign gate and keeps one with the view's gate", () => {
    const pasted = (gate: StoryGate) =>
      teamView(
        P1,
        privateSection({ blockId: "s9", gate }, paragraph("p9", text("Pasted"))),
        SECTION,
        P3,
        P4,
        LIST,
        TABLE,
      );
    const foreign = fold(pasted(PAIR));
    const own = fold(pasted(TEAM));

    expect(foreign.views.get(TEAM_SIGNATURE.sigHash)).toEqual({
      _tag: "folded",
      dropped: 1,
      exact: true,
      drops: [{ reason: "foreignGate" }],
    });
    expect(foreign.changed).toBe(false);
    expect(own.views.get(TEAM_SIGNATURE.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(childIds(own.core)).toEqual([null, "p1", "s9", "s1", "p3", "p4", "l1", "t1"]);
  });

  it("reports a view that fails normalization as invalid", () => {
    const untitled = viewInput({
      core: CORE,
      signature: PUBLIC,
      next: schema.nodeFromJSON({ type: "doc", content: [P1] }),
    });

    expect(fold(untitled).views.get(PUBLIC.sigHash)).toEqual({
      _tag: "invalid",
      reason: "invalidStructure",
    });
  });

  it("folds the edits of a view whose hidden block landed behind an inline anchor's paragraph", () => {
    const reordered = publicView(
      paragraph("p1", text("Public notes")),
      P3_VIEW,
      SECTION_ANCHOR,
      P4,
      LIST,
      TABLE,
    );
    const result = fold(reordered);

    expect(result.views.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect(textOf(result.core, "p1")).toBe("Public notes");
    expect(childIds(result.core)).toEqual([null, "p1", "s1", "p3", "p4", "l1", "t1"]);
    expect(textOf(result.core, "s1")).toBe("Secret");
  });

  it("marks a view projected from an older core as stale and applies none of it", () => {
    const view = {
      ...publicView(
        paragraph("p1", text("Public stale")),
        SECTION_ANCHOR,
        P3_VIEW,
        P4,
        LIST,
        TABLE,
      ),
      projectedFrom: storyDoc("Launch", P1),
    };
    const result = fold(view);

    expect(result.views.get(PUBLIC.sigHash)).toEqual({ _tag: "stale" });
    expect(result.changed).toBe(false);
  });

  it("folds the steps that applied when the recreate is inexact", () => {
    const core = storyDoc(
      "Launch",
      paragraph(null, text("ab"), gated("x", TEAM), text("cd")),
      paragraph("p9", text("Hello")),
    );
    const anchor = hiddenInline(anchorIdOf(projected(core, PUBLIC), "i@8:0"));
    const view = viewInput({
      core,
      signature: PUBLIC,
      next: storyDoc(
        "Launch",
        paragraph(null, text("ab")),
        paragraph("p2", anchor, text("cd")),
        paragraph("p9", text("Hello there")),
      ),
    });
    const result = foldPass(foldOptions({ core, views: [view] }));

    expect(result.views.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: false,
      drops: [],
    });
    expect(textOf(result.core, "p9")).toBe("Hello there");
    expect(docJson(result.core.child(1))).toEqual(
      nodeJson(paragraph("new1", text("ab"), gated("x", TEAM), text("cd"))),
    );
  });

  it("applies agent writes after view folds, in order, against blocks a view moved", () => {
    const view = viewInput({
      core: WRITE_CORE,
      signature: PUBLIC,
      next: storyDoc(
        "Launch",
        paragraph("p2", text("Two")),
        paragraph("p1", text("One")),
        paragraph("p3", text("Three")),
      ),
    });
    const result = foldPass(
      foldOptions({ core: WRITE_CORE, views: [view], writes: [FIRST_WRITE, SECOND_WRITE] }),
    );

    expect(() => result.core.check()).not.toThrow();
    expect(childIds(result.core)).toEqual([null, "p2", "p1", "a1", "a2", "p3"]);
    expect(
      Array.map(["w1", "w2"], (writeId) =>
        Array.map(result.writes.get(writeId) ?? [], ({ _tag }) => _tag),
      ),
    ).toEqual([["applied"], ["applied"]]);
  });

  it("applies agent writes first in, first out", () => {
    const result = foldPass(foldOptions({ core: WRITE_CORE, writes: [SECOND_WRITE, FIRST_WRITE] }));

    expect(result.writes.get("w2")).toEqual([
      { _tag: "rejected", opIndex: 0, reason: "blockNotFound" },
    ]);
    expect(childIds(result.core)).toEqual([null, "p1", "a1", "p2", "p3"]);
  });

  it("threads stream state from one write to the next, so a later stale frame is ignored", () => {
    const frame = (seq: number, value: string): StoryAgentOp => ({
      _tag: "streamText",
      streamId: "st1",
      after: { blockId: "p1" },
      seq,
      text: value,
      done: false,
    });
    const result = foldPass(
      foldOptions({
        core: WRITE_CORE,
        writes: [agentWrite("w1", frame(2, "Hello world")), agentWrite("w2", frame(1, "Hello"))],
      }),
    );

    expect(childIds(result.core)).toEqual([null, "p1", "s_st1_0", "p2", "p3"]);
    expect(textOf(result.core, "s_st1_0")).toBe("Hello world");
    expect(result.streams.get("st1")).toEqual({ seq: 2, phase: "open", updatedAt: 1000 });
  });
});
