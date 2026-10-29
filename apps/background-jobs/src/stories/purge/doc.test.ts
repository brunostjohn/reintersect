import type { StoryOpResult, StoryReadBlock } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { Effect, Option } from "effect";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { droppedMachineText, purgeStoryDoc, purgeTargetsOf } from "./doc.ts";
import { StoryDocPurge } from "./types.ts";

const STORY_ID = "story-purge";

const REPLY = { kind: "chatMessage", id: "reply-1" } as const;

const cited = (value: string, ref: string) =>
  text(value, {
    type: "provenance",
    attrs: { sources: [{ kind: "reply", ref, quote: "Ship it" }] },
  });

const block = (blockId: string, origin: StoryReadBlock["origin"]): StoryReadBlock => ({
  blockId,
  hash: "h",
  gate: null,
  origin,
  region: "body",
});

interface OriginFixture {
  readonly owner: "writer" | "requested" | "person";
  readonly humanAuthored: boolean;
  readonly lastHumanEditAt?: number;
}

const originOf = ({ owner, humanAuthored, lastHumanEditAt }: OriginFixture) => ({
  owner,
  humanAuthored,
  lastHumanEditAt: lastHumanEditAt ?? null,
  lastAgentWriteId: null,
});

const applied = (
  before: ReadonlyArray<StoryNodeJson>,
  after: ReadonlyArray<StoryNodeJson>,
): Extract<StoryOpResult, { readonly _tag: "applied" }> => ({
  _tag: "applied",
  opIndex: 0,
  blockIds: ["w1"],
  before,
  after,
  inverse: [],
});

describe("purgeTargetsOf", () => {
  it("claims writer and requested blocks no person authored, deletable only if never edited", () => {
    expect(
      purgeTargetsOf([
        block("w1", originOf({ owner: "writer", humanAuthored: false })),
        block("r1", originOf({ owner: "requested", humanAuthored: false, lastHumanEditAt: 5 })),
        block("w3", originOf({ owner: "writer", humanAuthored: false, lastHumanEditAt: 9 })),
        block("w2", originOf({ owner: "writer", humanAuthored: true })),
        block("p1", originOf({ owner: "person", humanAuthored: false })),
        block("u1", null),
      ]),
    ).toStrictEqual({ machineBlockIds: ["w1", "r1", "w3"], deletableBlockIds: ["w1"] });
  });
});

describe("droppedMachineText", () => {
  it("notices machine text a purge removed and ignores marks stripped from a person's block", () => {
    const cut = applied(
      [paragraph("w1", cited("Ship Friday.", "reply-1"), text(" Audit first."))],
      [paragraph("w1", text("Audit first."))],
    );
    const stripped = applied(
      [paragraph("p1", cited("Ship Friday.", "reply-1"))],
      [paragraph("p1", text("Ship Friday."))],
    );
    const gone = applied([paragraph("w1", cited("Ship Friday.", "reply-1"))], []);

    expect(droppedMachineText({ result: cut, machineBlockIds: ["w1"] })).toBe(true);
    expect(droppedMachineText({ result: stripped, machineBlockIds: ["w1"] })).toBe(false);
    expect(droppedMachineText({ result: stripped, machineBlockIds: ["p1"] })).toBe(false);
    expect(droppedMachineText({ result: gone, machineBlockIds: ["w1"] })).toBe(true);
  });
});

describe("purgeStoryDoc", () => {
  it.effect("reads the core and sends one persisted purge write", () =>
    Effect.gen(function* () {
      const memory = yield* makeStoryCollabClientMemory;

      yield* memory.seed({
        storyId: STORY_ID,
        doc: storyDocJson("Launch", paragraph("p1", cited("Ship Friday.", "reply-1"))),
      });

      const outcome = yield* purgeStoryDoc({
        storyId: STORY_ID,
        refs: [REPLY],
        writeId: "purge:story-purge:abc",
      }).pipe(Effect.provide(memory.layer));
      const requests = yield* memory.requests;
      const core = yield* memory.core(STORY_ID);

      expect(outcome).toMatchObject({
        _tag: "Purged",
        storyId: STORY_ID,
        changedBlocks: 1,
        droppedMachineText: false,
        result: { _tag: "applied", blockIds: ["p1"] },
      });
      expect(requests).toMatchObject([
        { _tag: "read", storyId: STORY_ID, request: { gates: null } },
        {
          _tag: "write",
          storyId: STORY_ID,
          request: {
            origin: { kind: "purge", writeId: "purge:story-purge:abc", passGate: null },
            ops: [
              { _tag: "purgeEvidence", refs: [REPLY], machineBlockIds: [], deletableBlockIds: [] },
            ],
            durability: "persisted",
          },
        },
      ]);
      expect(Option.map(core, (doc) => doc.textContent)).toStrictEqual(
        Option.some("LaunchShip Friday."),
      );
      expect(
        Option.map(core, (doc) => JSON.stringify(doc.toJSON()).includes("reply-1")),
      ).toStrictEqual(Option.some(false));
    }),
  );

  it.effect("skips a story the collab owner no longer has", () =>
    Effect.gen(function* () {
      const memory = yield* makeStoryCollabClientMemory;

      const outcome = yield* purgeStoryDoc({
        storyId: "story-gone",
        refs: [REPLY],
        writeId: "purge:story-gone:abc",
      }).pipe(Effect.provide(memory.layer));

      expect(outcome).toStrictEqual(StoryDocPurge.Missing({ storyId: "story-gone" }));
    }),
  );
});
