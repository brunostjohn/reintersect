import type { StoryGate } from "@reintersect/effect/schema";
import type { PendingWrite, StoryAgentOp, StoryOpResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { BlockOrigins } from "./originPatches";
import { describe, expect, it } from "@effect/vitest";
import {
  bulletList,
  listItem,
  paragraph,
  privateSection,
  text,
} from "@reintersect/story-doc/testing";
import { Array, HashMap, Option, Order } from "effect";
import { FlushBlockOrigin } from "#collab/types";
import { attributeHumanEdits, attributePass } from "./attribution";
import { messageSource, provenance } from "./citationFixtures";
import { agentWrite, docOf, insertAfter, P1, P3, SECRET, SECTION, TEAM } from "./testFixtures";

const NOW = 1_800_000_000_000;

const VIEW = { room: "story/story1/v/sigA@1", sigHash: "sigA" };

const OTHER_VIEW = { room: "story/story1/v/sigB@1", sigHash: "sigB" };

const P9 = paragraph("p9", text("Agent note"));

const applied = (blockIds: ReadonlyArray<string>, opIndex = 0): StoryOpResult => ({
  _tag: "applied",
  opIndex,
  blockIds,
  before: [],
  after: [],
  inverse: [],
});

const requestedWrite = (writeId: string, op: StoryAgentOp, requestedByMemberId: string) => {
  const write = agentWrite(writeId, op);

  return {
    ...write,
    request: { ...write.request, origin: { ...write.request.origin, requestedByMemberId } },
  } satisfies PendingWrite;
};

const purgeWrite = (writeId: string) => {
  const write = agentWrite(writeId, {
    _tag: "purgeEvidence",
    refs: [{ kind: "chatMessage", id: "reply1" }],
    machineBlockIds: [],
    deletableBlockIds: [],
  });

  return {
    ...write,
    request: { ...write.request, origin: { ...write.request.origin, kind: "purge" } },
  } satisfies PendingWrite;
};

const CITED_P1 = paragraph("p1", text("Public plan", provenance(messageSource("reply", "reply1"))));

const byBlock = Order.mapInput(
  Order.string,
  (patch: FlushBlockOrigin) => `${patch.blockId}:${patch._tag}`,
);

const sorted = (patches: ReadonlyArray<FlushBlockOrigin>) => Array.sort(patches, byBlock);

const list = (body: string) =>
  bulletList(
    "l1",
    listItem("li1", paragraph("pa", text(body))),
    listItem("li2", paragraph("pb", text("Keep"))),
  );

interface PassView {
  readonly base: Node;
  readonly next: Node;
  readonly gates?: ReadonlySet<StoryGate>;
}

interface PassOptions {
  readonly before: Node;
  readonly after: Node;
  readonly writes?: ReadonlyArray<PendingWrite>;
  readonly results?: ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;
  readonly views?: ReadonlyArray<PassView>;
  readonly origins?: BlockOrigins;
}

const pass = ({
  before,
  after,
  writes = [],
  results = new Map(),
  views = [],
  origins = HashMap.empty(),
}: PassOptions) =>
  attributePass({
    before,
    after,
    writes,
    results,
    views: Array.map(views, ({ base, next, gates = new Set<StoryGate>() }, index) => ({
      ...(index === 0 ? VIEW : OTHER_VIEW),
      gates,
      base,
      next,
    })),
    origins,
    now: NOW,
  });

const PERSON_BLOCK = {
  owner: "person" as const,
  humanAuthored: true,
  lastHumanEditAt: 1,
  lastAgentWriteId: null,
};

describe("attributePass", () => {
  it("records nothing when the pass left the core untouched", () => {
    const core = docOf(P1, P3);
    const result = pass({ before: core, after: core });

    expect(result.patches).toEqual([]);
    expect(result.human).toEqual([]);
  });

  it("marks a block the agent created with its write so the writer can revise it later", () => {
    const result = pass({
      before: docOf(P1, P3),
      after: docOf(P1, P9, P3),
      writes: [agentWrite("w1", insertAfter({ after: "p1", block: P9, gate: null }))],
      results: new Map([["w1", [applied(["p9"])]]]),
    });

    expect(result.patches).toEqual([
      FlushBlockOrigin.AgentCreated({
        blockId: "p9",
        writeId: "w1",
        requestedByMemberId: null,
        at: NOW,
      }),
    ]);
    expect(HashMap.get(result.origins, "p9")).toEqual(
      Option.some({
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: null,
        lastAgentWriteId: "w1",
      }),
    );
    expect(result.human).toEqual([]);
  });

  it("treats a requested block as the requester's edit for the priority rule", () => {
    const result = pass({
      before: docOf(P1, P3),
      after: docOf(P1, P9, P3),
      writes: [
        requestedWrite("ask1", insertAfter({ after: "p1", block: P9, gate: null }), "alice"),
      ],
      results: new Map([["ask1", [applied(["p9"])]]]),
    });

    expect(result.patches).toEqual([
      FlushBlockOrigin.AgentCreated({
        blockId: "p9",
        writeId: "ask1",
        requestedByMemberId: "alice",
        at: NOW,
      }),
    ]);
    expect(HashMap.get(result.origins, "p9")).toEqual(
      Option.some({
        owner: "requested",
        humanAuthored: false,
        lastHumanEditAt: NOW,
        lastAgentWriteId: "ask1",
      }),
    );
  });

  it("records a requested update as the requester's edit and keeps the block's owner", () => {
    const origins = HashMap.make([
      "p1",
      { ...PERSON_BLOCK, humanAuthored: false, owner: "writer" as const },
    ]);
    const result = pass({
      before: docOf(P1, P3),
      after: docOf(paragraph("p1", text("Public plan, asked")), P3),
      writes: [
        requestedWrite(
          "ask2",
          {
            _tag: "replaceBlock",
            blockId: "p1",
            expectedHash: "h",
            block: paragraph("p1", text("Public plan, asked")),
          },
          "bob",
        ),
      ],
      results: new Map([["ask2", [applied(["p1"])]]]),
      origins,
    });

    expect(result.patches).toEqual([
      FlushBlockOrigin.AgentUpdated({
        blockId: "p1",
        writeId: "ask2",
        requestedByMemberId: "bob",
        at: NOW,
      }),
    ]);
    expect(HashMap.get(result.origins, "p1")).toEqual(
      Option.some({
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: NOW,
        lastAgentWriteId: "ask2",
      }),
    );
  });

  it("records an agent update to a nested block on the block and every container around it", () => {
    const result = pass({
      before: docOf(P1, list("Draft")),
      after: docOf(P1, list("Revised")),
      writes: [
        agentWrite("w2", {
          _tag: "replaceBlock",
          blockId: "pa",
          expectedHash: "h",
          block: paragraph("pa", text("Revised")),
        }),
      ],
      results: new Map([["w2", [applied(["pa"])]]]),
    });

    expect(sorted(result.patches)).toEqual(
      sorted(
        Array.map(["l1", "li1", "pa"], (blockId) =>
          FlushBlockOrigin.AgentUpdated({
            blockId,
            writeId: "w2",
            requestedByMemberId: null,
            at: NOW,
          }),
        ),
      ),
    );
    expect(result.human).toEqual([]);
  });

  it("records an agent deletion as a removal", () => {
    const result = pass({
      before: docOf(P1, P3),
      after: docOf(P1),
      writes: [agentWrite("w3", { _tag: "deleteBlock", blockId: "p3", expectedHash: "h" })],
      results: new Map([["w3", [applied(["p3"])]]]),
    });

    expect(result.patches).toEqual([FlushBlockOrigin.Removed({ blockId: "p3", at: NOW })]);
  });

  it("treats a block an undo restores as an update that keeps its owner", () => {
    const result = pass({
      before: docOf(P1),
      after: docOf(P1, P3),
      writes: [
        agentWrite("undo1", {
          _tag: "revertWrite",
          writeId: "w3",
          changes: [{ _tag: "removeBlock", blockId: "p3", expectedHash: "h" }],
        }),
      ],
      results: new Map([["undo1", [applied(["p3"])]]]),
      origins: HashMap.make(["p3", PERSON_BLOCK]),
    });

    expect(result.patches).toEqual([
      FlushBlockOrigin.AgentUpdated({
        blockId: "p3",
        writeId: "undo1",
        requestedByMemberId: null,
        at: NOW,
      }),
    ]);
    expect(HashMap.get(result.origins, "p3")).toEqual(
      Option.some({ ...PERSON_BLOCK, lastAgentWriteId: "undo1" }),
    );
  });

  it("copies the source story's origins for absorbed blocks and protects them until they load", () => {
    const result = pass({
      before: docOf(P1),
      after: docOf(P1, P9),
      writes: [agentWrite("absorb1", { _tag: "absorbStory", fromStoryId: "story2", gate: null })],
      results: new Map([["absorb1", [applied(["p9"])]]]),
    });

    expect(result.patches).toEqual([
      FlushBlockOrigin.Copied({
        blockId: "p9",
        fromStoryId: "story2",
        writeId: "absorb1",
        at: NOW,
      }),
    ]);
    expect(HashMap.get(result.origins, "p9")).toEqual(
      Option.some({
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: null,
        lastAgentWriteId: null,
      }),
    );
  });

  it("records a person's create, update and delete even when nobody is known to have edited", () => {
    const before = docOf(P1, P3);
    const after = docOf(
      paragraph("p1", text("Public plan, edited")),
      paragraph("p5", text("Mine")),
    );
    const result = pass({ before, after, views: [{ base: before, next: after }] });

    expect(sorted(result.patches)).toEqual(
      sorted([
        FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: NOW }),
        FlushBlockOrigin.PersonCreated({ blockId: "p5", at: NOW }),
        FlushBlockOrigin.Removed({ blockId: "p3", at: NOW }),
      ]),
    );
    expect(HashMap.get(result.origins, "p5")).toEqual(
      Option.some({
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: NOW,
        lastAgentWriteId: null,
      }),
    );
    expect(HashMap.get(result.origins, "p1")).toEqual(
      Option.some({
        owner: "person",
        humanAuthored: false,
        lastHumanEditAt: NOW,
        lastAgentWriteId: null,
      }),
    );
    expect(
      Array.sort(
        Array.map(result.human, ({ blockId, kind, fromScratch, sources }) => ({
          blockId,
          kind,
          fromScratch,
          sources,
        })),
        Order.mapInput(Order.string, ({ blockId }: { readonly blockId: string }) => blockId),
      ),
    ).toEqual([
      { blockId: "p1", kind: "updated", fromScratch: false, sources: [VIEW] },
      { blockId: "p3", kind: "removed", fromScratch: false, sources: [VIEW] },
      { blockId: "p5", kind: "created", fromScratch: true, sources: [VIEW] },
    ]);
  });

  it("marks a nested person's edit on its containers but opens only the innermost change", () => {
    const before = docOf(P1, list("Draft"));
    const after = docOf(P1, list("Draft, typed"));
    const result = pass({ before, after, views: [{ base: before, next: after }] });

    expect(sorted(result.patches)).toEqual(
      sorted(
        Array.map(["l1", "li1", "pa"], (blockId) =>
          FlushBlockOrigin.PersonUpdated({ blockId, at: NOW }),
        ),
      ),
    );
    expect(Array.map(result.human, ({ blockId }) => blockId)).toEqual(["pa"]);
  });

  it("keeps a person's edit when the agent changes the same list in the same pass", () => {
    const before = docOf(P1, list("Draft"));
    const humanEdited = docOf(
      P1,
      bulletList(
        "l1",
        listItem("li1", paragraph("pa", text("Draft"))),
        listItem("li2", paragraph("pb", text("Keep, typed"))),
      ),
    );
    const after = docOf(
      P1,
      bulletList(
        "l1",
        listItem("li1", paragraph("pa", text("Agent"))),
        listItem("li2", paragraph("pb", text("Keep, typed"))),
      ),
    );
    const result = pass({
      before,
      after,
      writes: [
        agentWrite("w4", {
          _tag: "replaceBlock",
          blockId: "pa",
          expectedHash: "h",
          block: paragraph("pa", text("Agent")),
        }),
      ],
      results: new Map([["w4", [applied(["pa"])]]]),
      views: [{ base: before, next: humanEdited }],
    });
    const tags = (blockId: string) =>
      Array.map(
        Array.filter(result.patches, (patch) => patch.blockId === blockId),
        ({ _tag }) => _tag,
      );

    expect(tags("pa")).toEqual(["AgentUpdated"]);
    expect(tags("pb")).toEqual(["PersonUpdated"]);
    expect(tags("li2")).toEqual(["PersonUpdated"]);
    expect(tags("l1")).toEqual(["AgentUpdated", "PersonUpdated"]);
    expect(Array.map(result.human, ({ blockId }) => blockId)).toEqual(["pb"]);
  });

  it("attributes a person's change to the view it came from", () => {
    const before = docOf(P1, P3);
    const after = docOf(P1, paragraph("p3", text("Ship Monday")));
    const result = pass({
      before,
      after,
      views: [
        { base: before, next: before },
        { base: before, next: after },
      ],
    });

    expect(Array.map(result.human, ({ sources }) => sources)).toEqual([[OTHER_VIEW]]);
  });

  it("attributes an id-less insert only to the views that can see its block", () => {
    const before = docOf(P1, SECTION, P3);
    const after = docOf(
      P1,
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("p2", text(SECRET)),
        paragraph("p7", text("Private follow-up")),
      ),
      P3,
    );
    const result = pass({
      before,
      after,
      views: [
        { base: before, next: before },
        { base: before, next: before, gates: new Set([TEAM]) },
      ],
    });

    expect(Array.map(result.human, ({ blockId, sources }) => ({ blockId, sources }))).toEqual([
      { blockId: "p7", sources: [OTHER_VIEW] },
    ]);
  });

  it("leaves the origin of every block a purge only stripped untouched", () => {
    const origins = HashMap.make(["p1", PERSON_BLOCK]);
    const result = pass({
      before: docOf(CITED_P1, P3),
      after: docOf(P1, P3),
      writes: [purgeWrite("purge:story1:abc")],
      results: new Map([["purge:story1:abc", [applied(["p1"])]]]),
      origins,
    });

    expect(result.patches).toEqual([]);
    expect(result.origins).toEqual(origins);
    expect(result.human).toEqual([]);
  });

  it("still records the blocks a purge removed", () => {
    const result = pass({
      before: docOf(P1, P9),
      after: docOf(P1),
      writes: [purgeWrite("purge:story1:def")],
      results: new Map([["purge:story1:def", [applied(["p9"])]]]),
    });

    expect(result.patches).toEqual([FlushBlockOrigin.Removed({ blockId: "p9", at: NOW })]);
    expect(result.human).toEqual([]);
  });

  it("keeps a person's edit made in the same pass as a purge", () => {
    const before = docOf(CITED_P1, P3);
    const typed = paragraph("p3", text("Ship Monday"));
    const result = pass({
      before,
      after: docOf(P1, typed),
      writes: [purgeWrite("purge:story1:ghi")],
      results: new Map([["purge:story1:ghi", [applied(["p1"])]]]),
      views: [{ base: before, next: docOf(CITED_P1, typed) }],
    });

    expect(result.patches).toEqual([FlushBlockOrigin.PersonUpdated({ blockId: "p3", at: NOW })]);
    expect(Array.map(result.human, ({ blockId }) => blockId)).toEqual(["p3"]);
  });

  it("never treats a person restoring a block as writing it from scratch", () => {
    const before = docOf(P1);
    const after = docOf(P1, P3);
    const result = pass({
      before,
      after,
      views: [{ base: before, next: after }],
      origins: HashMap.make([
        "p3",
        { ...PERSON_BLOCK, humanAuthored: false, owner: "writer" as const },
      ]),
    });

    expect(result.patches).toEqual([FlushBlockOrigin.PersonUpdated({ blockId: "p3", at: NOW })]);
    expect(Array.map(result.human, ({ fromScratch }) => fromScratch)).toEqual([false]);
  });
});

describe("attributeHumanEdits", () => {
  it("records every replayed change as a person's edit", () => {
    const result = attributeHumanEdits({
      before: docOf(P1, P3),
      after: docOf(paragraph("p1", text("Replayed")), P3, P9),
      origins: HashMap.empty(),
      now: NOW,
    });

    expect(sorted(result.patches)).toEqual(
      sorted([
        FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: NOW }),
        FlushBlockOrigin.PersonCreated({ blockId: "p9", at: NOW }),
      ]),
    );
  });
});
