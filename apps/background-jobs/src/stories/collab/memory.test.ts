import type { StoryLiveKind, StoryRegionKind } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryWriteRequest } from "@reintersect/story-doc";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { blockHash } from "@reintersect/story-doc";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  storyTestSchema,
  text,
} from "@reintersect/story-doc/testing";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Equal, Exit, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryCollabNotFoundError } from "#stories/collab/errors";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";

type StoryCollabMemory = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

const TEAM = circleStoryGate("team1");

const STORY_ID = "story1";

const SEED = storyDocJson(
  "Launch",
  paragraph("p1", text("Hello")),
  paragraph("p2", text("Shared "), gated("team detail", TEAM)),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("sp", text("Team only"))),
);

const marker = (blockId: string, kind: StoryRegionKind): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const live = (blockId: string, kind: StoryLiveKind): StoryNodeJson => ({
  type: STORY_NODE.live,
  attrs: { blockId, kind },
});

const agentWrite = (ops: Array.NonEmptyReadonlyArray<StoryAgentOp>): StoryWriteRequest => ({
  origin: {
    kind: "agent",
    writeId: "write1",
    passGate: null,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops,
  durability: "applied",
});

const frame = (seq: number, value: string, done: boolean): StoryAgentOp => ({
  _tag: "streamText",
  streamId: "st1",
  after: { blockId: "p1" },
  seq,
  text: value,
  done,
});

const withMemory = <A, E>(
  test: (memory: StoryCollabMemory) => Effect.Effect<A, E, StoryCollabClient>,
) =>
  Effect.flatMap(makeStoryCollabClientMemory, (memory) =>
    Effect.provide(test(memory), memory.layer),
  );

describe("makeStoryCollabClientMemory", () => {
  it.effect("applies a write and reads the core back", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        yield* memory.seed({ storyId: STORY_ID, doc: SEED });

        const request = agentWrite([
          {
            _tag: "insertBlocks",
            after: { blockId: "p1" },
            blocks: [paragraph(null, text("World"))],
            gate: null,
          },
        ]);
        const written = yield* client.write({ storyId: STORY_ID, request });
        const story = yield* client.read({ storyId: STORY_ID, request: { gates: null } });
        const core = yield* memory.core(STORY_ID);

        expect(written.coreSeq).toBe(1);
        expect(written.results).toMatchObject([
          { _tag: "applied", opIndex: 0, blockIds: ["memory1"] },
        ]);
        expect(story.doc).toStrictEqual(Option.getOrThrow(core).toJSON());
        expect(story.coreSeq).toBe(1);
        expect(
          Array.map(story.blocks, ({ blockId, gate, region }) => ({ blockId, gate, region })),
        ).toStrictEqual([
          { blockId: "p1", gate: null, region: "body" },
          { blockId: "memory1", gate: null, region: "body" },
          { blockId: "p2", gate: null, region: "body" },
          { blockId: "s1", gate: TEAM, region: "body" },
          { blockId: "sp", gate: TEAM, region: "body" },
        ]);
        expect(yield* memory.requests).toStrictEqual([
          { _tag: "write", storyId: STORY_ID, request },
          { _tag: "read", storyId: STORY_ID, request: { gates: null } },
        ]);
      }),
    ),
  );

  it.effect("hides gated blocks from a read whose gates don't pass them", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        yield* memory.seed({ storyId: STORY_ID, doc: SEED });

        const outsider = yield* client.read({ storyId: STORY_ID, request: { gates: [] } });
        const member = yield* client.read({ storyId: STORY_ID, request: { gates: [TEAM] } });
        const outsiderDoc = JSON.stringify(outsider.doc);

        expect(Array.map(outsider.blocks, ({ blockId }) => blockId)).toStrictEqual(["p1", "p2"]);
        expect(outsiderDoc).not.toContain("Team only");
        expect(outsiderDoc).not.toContain("team detail");
        expect(outsiderDoc).toContain(STORY_NODE.hiddenBlock);
        expect(outsiderDoc).toContain(STORY_NODE.hiddenInline);
        expect(Array.map(member.blocks, ({ blockId }) => blockId)).toStrictEqual([
          "p1",
          "p2",
          "s1",
          "sp",
        ]);
        expect(JSON.stringify(member.doc)).toContain("Team only");
      }),
    ),
  );

  it.effect("hashes each block from the core, the same for every reader", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        yield* memory.seed({ storyId: STORY_ID, doc: SEED });

        const full = yield* client.read({ storyId: STORY_ID, request: { gates: null } });
        const again = yield* client.read({ storyId: STORY_ID, request: { gates: null } });
        const outsider = yield* client.read({ storyId: STORY_ID, request: { gates: [] } });
        const hashOf = (blocks: typeof full.blocks, blockId: string) =>
          Array.findFirst(blocks, (block) => block.blockId === blockId).pipe(
            Option.map(({ hash }) => hash),
          );
        const schema = storyTestSchema();

        expect(again.blocks).toStrictEqual(full.blocks);
        expect(hashOf(full.blocks, "p1")).toStrictEqual(
          Option.some(blockHash(schema.nodeFromJSON(paragraph("p1", text("Hello"))))),
        );
        expect(hashOf(outsider.blocks, "p2")).toStrictEqual(hashOf(full.blocks, "p2"));
        expect(hashOf(full.blocks, "p2")).toStrictEqual(
          Option.some(
            blockHash(
              schema.nodeFromJSON(paragraph("p2", text("Shared "), gated("team detail", TEAM))),
            ),
          ),
        );
      }),
    ),
  );

  it.effect("reads regions from the story layout", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson(
            "Launch",
            marker("rNow", "now"),
            paragraph("n1", text("Now.")),
            live("l1", "conversations"),
            paragraph("b1", text("Body.")),
            marker("rHist", "history"),
            paragraph("h1", text("Started.")),
          ),
        });

        const story = yield* client.read({ storyId: STORY_ID, request: { gates: null } });

        expect(Array.map(story.blocks, ({ blockId, region }) => [blockId, region])).toStrictEqual([
          ["rNow", "now"],
          ["n1", "now"],
          ["l1", "live"],
          ["b1", "body"],
          ["rHist", "history"],
          ["h1", "history"],
        ]);
      }),
    ),
  );

  it.effect("threads stream state across writes", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        yield* memory.seed({ storyId: STORY_ID, doc: SEED });

        const opened = yield* client.write({
          storyId: STORY_ID,
          request: agentWrite([frame(1, "Hello", false)]),
        });
        const finished = yield* client.write({
          storyId: STORY_ID,
          request: agentWrite([frame(2, "Hello.", true)]),
        });
        const late = yield* client.write({
          storyId: STORY_ID,
          request: agentWrite([frame(3, "Hello again", false)]),
        });

        expect(opened.results).toMatchObject([{ _tag: "applied", blockIds: ["s_st1_0"] }]);
        expect(Array.map([opened, finished, late], ({ coreSeq }) => coreSeq)).toStrictEqual([
          1, 2, 2,
        ]);
        expect(late.results).toMatchObject([{ _tag: "rejected", reason: "streamClosed" }]);
      }),
    ),
  );

  it.effect("fails a missing story as not found and still records the request", () =>
    withMemory((memory) =>
      Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        const exit = yield* client
          .read({ storyId: "missing", request: { gates: null } })
          .pipe(Effect.exit);

        expect(
          Equal.equals(exit, Exit.fail(new StoryCollabNotFoundError({ storyId: "missing" }))),
        ).toBe(true);
        expect(yield* memory.requests).toStrictEqual([
          { _tag: "read", storyId: "missing", request: { gates: null } },
        ]);
      }),
    ),
  );
});
