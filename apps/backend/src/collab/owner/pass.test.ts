import type { StoryGate } from "@reintersect/effect/schema";
import type { ProjectOptions } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { MAX_STORY_VIEW_NODE_SIZE, STORY_FRAGMENT } from "@reintersect/story-doc";
import { gated, paragraph, privateSection, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashSet, Option } from "effect";
import { vi } from "vitest";
import * as Y from "yjs";
import { type OwnerStory, STORY_VIEW_FAILURE_LIMIT } from "#collab/owner/state";
import { markViewDirty } from "#collab/owner/views";
import { readFragment } from "#collab/owner/yjs";
import { provenance } from "./citationFixtures";
import { runPass } from "./pass";
import {
  agentWrite,
  anchorOf,
  blockIds,
  bytesText,
  CLIENT_ORIGIN,
  CORE,
  childIds,
  clientEdit,
  docOf,
  editDoc,
  hiddenInline,
  insertAfter,
  movedAboveSection,
  P1,
  P3,
  PAIR,
  PUBLIC,
  readView,
  registered,
  SECRET,
  SECTION,
  SECTION_ANCHOR,
  SHIP_CORE,
  SHIP_P3,
  SHIP_P3_VIEW,
  schema,
  storyOf,
  TEAM,
  TEAM_VIEW,
  updatesOf,
  viewOf,
} from "./testFixtures";

vi.mock("@reintersect/story-doc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/story-doc")>();
  const effect = await import("effect");

  return {
    ...actual,
    project: (core: Node, options: ProjectOptions) =>
      options.signature.sigHash.startsWith("leaky-") && core.textContent.includes("LEAK")
        ? effect.Either.left(new actual.LeakViolation({ reason: "foreignGate" }))
        : actual.project(core, options),
  };
});

const LEAKY = { gates: new Set<StoryGate>(), sigHash: "leaky-signature" };

const ALSO_LEAKY = { gates: new Set<StoryGate>(), sigHash: "leaky-second" };

const REVISED_P1 = paragraph("p1", text("Public plan, revised"));

const pass = (story: OwnerStory) =>
  runPass({ story, isProtected: () => false, newBlockId: blockIds(), now: 1000 });

const bothViews = () => registered(registered(storyOf(CORE), PUBLIC), TEAM_VIEW);

const sectionWith = (secret: string) =>
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text(secret)));

const textOf = (doc: Node, blockId: string) =>
  Option.getOrThrow(Array.findFirst(doc.children, (child) => child.attrs.blockId === blockId))
    .textContent;

const injectUnknownNode = (story: OwnerStory) => {
  const { ydoc } = viewOf(story, PUBLIC);

  ydoc.transact(
    () => ydoc.getXmlFragment(STORY_FRAGMENT).insert(1, [new Y.XmlElement("pollFromTheFuture")]),
    CLIENT_ORIGIN,
  );

  return markViewDirty(story, PUBLIC.sigHash);
};

describe("runPass", () => {
  it("folds a typed edit into the core and every view that can see it", () => {
    const story = clientEdit({
      story: bothViews(),
      signature: TEAM_VIEW,
      node: docOf(REVISED_P1, SECTION, P3),
    });
    const coreBefore = Y.encodeStateAsUpdate(story.coreDoc);
    const result = pass(story);
    const replica = new Y.Doc();

    expect(textOf(result.story.core, "p1")).toBe("Public plan, revised");
    expect(readView(result.story, PUBLIC).eq(docOf(REVISED_P1, SECTION_ANCHOR, P3))).toBe(true);
    expect(readView(result.story, TEAM_VIEW).eq(result.story.core)).toBe(true);
    expect(new Set(result.written)).toEqual(new Set([PUBLIC.sigHash, TEAM_VIEW.sigHash]));

    Y.applyUpdate(replica, coreBefore);
    Y.applyUpdate(replica, Option.getOrThrow(result.coreUpdate));

    expect(Either.getOrThrow(readFragment({ doc: replica, schema })).eq(result.story.core)).toBe(
      true,
    );

    for (const signature of [PUBLIC, TEAM_VIEW]) {
      const view = viewOf(result.story, signature);

      expect(view.dirty).toBe(false);
      expect(view.projectedFrom).toBe(result.story.core);
      expect(view.projection.doc.eq(readView(result.story, signature))).toBe(true);
    }
  });

  it("never sends gated text to a view without the gate, in its doc or its updates", () => {
    const story = bothViews();
    const publicUpdates = updatesOf(viewOf(story, PUBLIC).ydoc);
    const edited = clientEdit({
      story,
      signature: TEAM_VIEW,
      node: docOf(
        P1,
        sectionWith(`${SECRET} canary-section`),
        paragraph("p3", text("Ship Friday"), gated(" canary-inline", TEAM)),
      ),
    });
    const result = pass(edited);
    const publicDoc = viewOf(result.story, PUBLIC).ydoc;

    expect(result.story.core.textContent).toContain("canary-section");
    expect(result.story.core.textContent).toContain("canary-inline");
    expect(
      readView(result.story, PUBLIC).eq(
        docOf(
          P1,
          SECTION_ANCHOR,
          paragraph("p3", text("Ship Friday"), hiddenInline(anchorOf(PUBLIC, "i:p3:0"))),
        ),
      ),
    ).toBe(true);
    expect(publicUpdates.length).toBeGreaterThan(0);

    for (const bytes of [...publicUpdates, Y.encodeStateAsUpdate(publicDoc)]) {
      expect(bytesText(bytes)).not.toContain("canary");
      expect(bytesText(bytes)).not.toContain(SECRET);
    }

    expect(JSON.stringify(readView(result.story, PUBLIC).toJSON())).not.toContain("canary");
    expect(readView(result.story, TEAM_VIEW).textContent).toContain("canary-inline");
  });

  it("writes nothing to a view that cannot see a hidden edit, and keeps folding it correctly", () => {
    const story = bothViews();
    const publicUpdates = updatesOf(viewOf(story, PUBLIC).ydoc);
    const hidden = pass(
      clientEdit({
        story,
        signature: TEAM_VIEW,
        node: docOf(P1, sectionWith(`${SECRET}, so cut travel`), P3),
      }),
    );

    expect(hidden.written).not.toContain(PUBLIC.sigHash);
    expect(publicUpdates).toEqual([]);
    expect(viewOf(hidden.story, PUBLIC).projectedFrom).toBe(hidden.story.core);

    const visible = pass(
      clientEdit({
        story: hidden.story,
        signature: PUBLIC,
        node: docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Friday at noon"))),
      }),
    );

    expect(textOf(visible.story.core, "p3")).toBe("Ship Friday at noon");
    expect(textOf(visible.story.core, "s1")).toBe(`${SECRET}, so cut travel`);
    expect(visible.folds.get(PUBLIC.sigHash)).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
  });

  it("folds two dirty views in one pass and shows each view the other's edit", () => {
    const withTeamEdit = clientEdit({
      story: bothViews(),
      signature: TEAM_VIEW,
      node: docOf(REVISED_P1, SECTION, P3),
    });
    const result = pass(
      clientEdit({
        story: withTeamEdit,
        signature: PUBLIC,
        node: docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday"))),
      }),
    );

    expect(textOf(result.story.core, "p1")).toBe("Public plan, revised");
    expect(textOf(result.story.core, "p3")).toBe("Ship Monday");
    expect(
      readView(result.story, PUBLIC).eq(
        docOf(REVISED_P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday"))),
      ),
    ).toBe(true);
    expect(readView(result.story, TEAM_VIEW).eq(result.story.core)).toBe(true);
    expect(result.folds.get(PUBLIC.sigHash)?._tag).toBe("folded");
    expect(result.folds.get(TEAM_VIEW.sigHash)?._tag).toBe("folded");
  });

  it("quarantines a view whose projection leaks and writes nothing to it", () => {
    const story = registered(bothViews(), LEAKY);
    const leakyUpdates = updatesOf(viewOf(story, LEAKY).ydoc);
    const leakyBefore = readView(story, LEAKY);
    const result = pass(
      clientEdit({
        story,
        signature: TEAM_VIEW,
        node: docOf(paragraph("p1", text("LEAK report")), SECTION, P3),
      }),
    );

    expect(result.quarantine).toEqual([{ sigHash: LEAKY.sigHash }]);
    expect(result.written).not.toContain(LEAKY.sigHash);
    expect(result.written).toContain(PUBLIC.sigHash);
    expect(leakyUpdates).toEqual([]);
    expect(readView(result.story, LEAKY).eq(leakyBefore)).toBe(true);
    expect(textOf(readView(result.story, PUBLIC), "p1")).toBe("LEAK report");
  });

  it("quarantines every view whose projection leaks in the same pass", () => {
    const story = registered(registered(bothViews(), LEAKY), ALSO_LEAKY);
    const result = pass(
      clientEdit({
        story,
        signature: TEAM_VIEW,
        node: docOf(paragraph("p1", text("LEAK report")), SECTION, P3),
      }),
    );

    expect(result.quarantine).toEqual([
      { sigHash: ALSO_LEAKY.sigHash },
      { sigHash: LEAKY.sigHash },
    ]);
    expect(result.written).not.toContain(LEAKY.sigHash);
    expect(result.written).not.toContain(ALSO_LEAKY.sigHash);
    expect(result.written).toContain(PUBLIC.sigHash);
  });

  it("holds a view that fails to parse three passes running and never overwrites it", () => {
    const first = pass(injectUnknownNode(registered(storyOf(CORE), PUBLIC)));
    const second = pass(first.story);
    const third = pass(second.story);
    const fourth = pass(markViewDirty(third.story, PUBLIC.sigHash));
    const held = viewOf(fourth.story, PUBLIC);

    expect(first.invalidViews).toEqual([
      { sigHash: PUBLIC.sigHash, reason: "invalidJson", failures: 1, hold: "retrying" },
    ]);
    expect(first.written).toEqual([]);
    expect(viewOf(first.story, PUBLIC)).toMatchObject({ dirty: true, failures: 1 });
    expect(second.invalidViews).toEqual([
      { sigHash: PUBLIC.sigHash, reason: "invalidJson", failures: 2, hold: "retrying" },
    ]);
    expect(third.invalidViews).toEqual([
      {
        sigHash: PUBLIC.sigHash,
        reason: "invalidJson",
        failures: STORY_VIEW_FAILURE_LIMIT,
        hold: "held",
      },
    ]);
    expect(viewOf(third.story, PUBLIC)).toMatchObject({
      dirty: false,
      failures: STORY_VIEW_FAILURE_LIMIT,
    });
    expect(fourth.invalidViews).toEqual([
      {
        sigHash: PUBLIC.sigHash,
        reason: "invalidJson",
        failures: STORY_VIEW_FAILURE_LIMIT + 1,
        hold: "stillHeld",
      },
    ]);
    expect([...third.written, ...fourth.written]).toEqual([]);
    expect(Option.isSome(held.heldBase)).toBe(true);
    expect(held.ydoc.getXmlFragment(STORY_FRAGMENT).get(1)).toMatchObject({
      nodeName: "pollFromTheFuture",
    });
  });

  it("holds a view too large to fold instead of overwriting it", () => {
    const huge = docOf(
      paragraph("p1", text("b".repeat(MAX_STORY_VIEW_NODE_SIZE))),
      SECTION_ANCHOR,
      P3,
    );
    const first = pass(
      clientEdit({ story: registered(storyOf(CORE), PUBLIC), signature: PUBLIC, node: huge }),
    );
    const third = pass(pass(first.story).story);

    expect(first.invalidViews).toEqual([
      { sigHash: PUBLIC.sigHash, reason: "tooLarge", failures: 1, hold: "retrying" },
    ]);
    expect(third.invalidViews).toEqual([
      {
        sigHash: PUBLIC.sigHash,
        reason: "tooLarge",
        failures: STORY_VIEW_FAILURE_LIMIT,
        hold: "held",
      },
    ]);
    expect([...first.written, ...third.written]).toEqual([]);
    expect(textOf(third.story.core, "p1")).toBe("Public plan");
    expect(readView(third.story, PUBLIC).eq(huge)).toBe(true);
  });

  it("keeps a view whose anchors can't go back in core order and folds it once they can", () => {
    const moved = movedAboveSection(REVISED_P1);
    const p9 = paragraph("p9", text("Team note"));
    const first = pass(
      clientEdit({
        story: registered(registered(storyOf(SHIP_CORE), PUBLIC), TEAM_VIEW),
        signature: PUBLIC,
        node: moved,
      }),
    );
    const second = pass(first.story);
    const third = pass(second.story);

    expect(first.invalidViews).toEqual([
      { sigHash: PUBLIC.sigHash, reason: "anchorOrder", failures: 1, hold: "retrying" },
    ]);
    expect(third.invalidViews).toEqual([
      {
        sigHash: PUBLIC.sigHash,
        reason: "anchorOrder",
        failures: STORY_VIEW_FAILURE_LIMIT,
        hold: "held",
      },
    ]);
    expect(textOf(third.story.core, "p1")).toBe("Public plan");
    expect(readView(third.story, PUBLIC).eq(moved)).toBe(true);

    const teamEdited = pass(
      clientEdit({
        story: third.story,
        signature: TEAM_VIEW,
        node: docOf(P1, SECTION, SHIP_P3, p9),
      }),
    );

    expect(textOf(teamEdited.story.core, "p9")).toBe("Team note");
    expect(teamEdited.written).not.toContain(PUBLIC.sigHash);
    expect(readView(teamEdited.story, PUBLIC).eq(moved)).toBe(true);

    const fixed = pass(
      clientEdit({
        story: teamEdited.story,
        signature: PUBLIC,
        node: docOf(REVISED_P1, SECTION_ANCHOR, SHIP_P3_VIEW),
      }),
    );

    expect(fixed.invalidViews).toEqual([]);
    expect(
      readView(fixed.story, PUBLIC).eq(docOf(REVISED_P1, SECTION_ANCHOR, SHIP_P3_VIEW, p9)),
    ).toBe(true);
    expect(viewOf(fixed.story, PUBLIC)).toMatchObject({ dirty: true, failures: 0 });
    expect(Option.isNone(viewOf(fixed.story, PUBLIC).heldBase)).toBe(true);

    const folded = pass(fixed.story);

    expect(textOf(folded.story.core, "p1")).toBe("Public plan, revised");
    expect(textOf(folded.story.core, "p9")).toBe("Team note");
    expect(textOf(folded.story.core, "s1")).toBe(SECRET);
    expect(viewOf(folded.story, PUBLIC).dirty).toBe(false);
  });

  it("reconciles a view whose projection went stale while it failed, then folds it", () => {
    const failing = injectUnknownNode(bothViews());
    const first = pass(
      clientEdit({ story: failing, signature: TEAM_VIEW, node: docOf(REVISED_P1, SECTION, P3) }),
    );

    expect(viewOf(first.story, PUBLIC).projectedFrom).not.toBe(first.story.core);

    const fixed = clientEdit({
      story: first.story,
      signature: PUBLIC,
      node: docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday"))),
    });
    const second = pass(fixed);
    const merged = docOf(REVISED_P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday")));

    expect(second.folds.get(PUBLIC.sigHash)?._tag).toBe("stale");
    expect(second.coreUpdate).toEqual(Option.none());
    expect(readView(second.story, PUBLIC).eq(merged)).toBe(true);
    expect(viewOf(second.story, PUBLIC)).toMatchObject({ dirty: true, failures: 0 });
    expect(viewOf(second.story, PUBLIC).projectedFrom).toBe(second.story.core);

    const third = pass(second.story);

    expect(textOf(third.story.core, "p1")).toBe("Public plan, revised");
    expect(textOf(third.story.core, "p3")).toBe("Ship Monday");
    expect(readView(third.story, PUBLIC).eq(merged)).toBe(true);
    expect(viewOf(third.story, PUBLIC).dirty).toBe(false);
  });

  it("applies a queued agent write after the views fold and returns its result", () => {
    const edited = clientEdit({
      story: registered(storyOf(CORE), TEAM_VIEW),
      signature: TEAM_VIEW,
      node: docOf(P1, paragraph("v1", text("Typed by a person")), SECTION, P3),
    });
    const result = pass({
      ...edited,
      writes: [
        agentWrite(
          "w1",
          insertAfter({ after: "v1", block: paragraph("a1", text("Agent note")), gate: null }),
        ),
      ],
    });

    expect(result.results.get("w1")).toEqual([
      expect.objectContaining({ _tag: "applied", opIndex: 0, blockIds: ["a1"] }),
    ]);
    expect(childIds(result.story.core)).toEqual([null, "p1", "v1", "a1", "s1", "p3"]);
    expect(readView(result.story, TEAM_VIEW).eq(result.story.core)).toBe(true);
    expect(result.story.writes).toEqual([]);
  });

  it("reports a new private section gate once and hides it from views without it", () => {
    const story = bothViews();
    const result = pass({
      ...story,
      writes: [
        agentWrite(
          "w2",
          insertAfter({ after: "p3", block: paragraph("q1", text("Pair notes")), gate: PAIR }),
        ),
      ],
    });
    const publicView = readView(result.story, PUBLIC);

    expect(result.gatesAdded).toEqual([PAIR]);
    expect(HashSet.has(result.story.gateUniverse, PAIR)).toBe(true);
    expect(HashSet.has(result.story.gateUniverse, TEAM)).toBe(true);
    expect(publicView.lastChild?.type.name).toBe(STORY_NODE.hiddenBlock);
    expect(publicView.textContent).not.toContain("Pair notes");
    expect(readView(result.story, TEAM_VIEW).lastChild?.type.name).toBe(STORY_NODE.hiddenBlock);
    expect(pass(result.story).gatesAdded).toEqual([]);
  });

  it("counts a gate only a citation uses so its members see the cited run and others don't", () => {
    const story = registered(registered(storyOf(docOf(P1, P3)), PUBLIC), TEAM_VIEW);
    const cited = paragraph(
      "p4",
      text(
        "Budget moved",
        provenance({ kind: "chat_message", ref: "m1", quote: null, gate: TEAM }),
      ),
    );
    const result = pass({
      ...story,
      writes: [agentWrite("w-cite", insertAfter({ after: "p1", block: cited, gate: null }))],
    });

    expect(HashSet.has(story.gateUniverse, TEAM)).toBe(false);
    expect(result.gatesAdded).toEqual([TEAM]);
    expect(HashSet.has(result.story.gateUniverse, TEAM)).toBe(true);
    expect(readView(result.story, TEAM_VIEW).textContent).toContain("Budget moved");
    expect(readView(result.story, PUBLIC).textContent).not.toContain("Budget moved");
    expect(textOf(readView(result.story, PUBLIC), "p3")).toBe("Ship Friday");
  });

  it("does nothing when no view is dirty and nothing is queued", () => {
    const story = bothViews();
    const publicUpdates = updatesOf(viewOf(story, PUBLIC).ydoc);
    const result = pass(story);

    expect(result.coreUpdate).toEqual(Option.none());
    expect(result.written).toEqual([]);
    expect(result.story.core).toBe(story.core);
    expect(publicUpdates).toEqual([]);
  });

  it("leaves a failing view's doc untouched and folds it once it parses again", () => {
    const story = injectUnknownNode(registered(storyOf(CORE), PUBLIC));
    const result = pass(story);
    const { ydoc } = viewOf(result.story, PUBLIC);

    expect(ydoc.getXmlFragment(STORY_FRAGMENT).get(1)).toMatchObject({
      nodeName: "pollFromTheFuture",
    });

    editDoc(ydoc, docOf(P1, SECTION_ANCHOR, paragraph("p3", text("Ship Monday"))));

    const healed = pass(markViewDirty(result.story, PUBLIC.sigHash));

    expect(healed.invalidViews).toEqual([]);
    expect(textOf(healed.story.core, "p3")).toBe("Ship Monday");
    expect(viewOf(healed.story, PUBLIC)).toMatchObject({ dirty: false, failures: 0 });
  });
});
