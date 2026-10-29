import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import type { NonEmptyReadonlyArray } from "effect/Array";
import type { StorySourceRetirer } from "#collab/owner/ops";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { schemaFingerprint } from "@reintersect/story-doc";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { Effect, Layer, type Option } from "effect";
import { vi } from "vitest";
import { durableAbsorb, prepareWrite, unabsorbedSources } from "#collab/owner/ops";
import { StoryCollabSchema } from "#collab/owner/schema";
import { loadedDoc, schema } from "#collab/owner/testFixtures";
import { encodeState } from "#collab/owner/yjs";
import { StoryNotFoundError } from "#collab/types";

interface CoverageQuestion {
  readonly audience: { readonly gate: string };
  readonly gate: Option.Option<string>;
}

const mocks = vi.hoisted(() => ({
  covered: new Set<string>(),
  asked: [] as Array<{ readonly audience: string; readonly passGate: string | null }>,
}));

vi.mock("@reintersect/background-jobs/stories/access", async () => {
  const { Effect: MockEffect, Option: MockOption } = await import("effect");

  return {
    coversGate: ({ audience, gate }: CoverageQuestion) =>
      MockEffect.sync(() => {
        mocks.asked.push({ audience: audience.gate, passGate: MockOption.getOrNull(gate) });

        return mocks.covered.has(audience.gate);
      }),
  };
});

const DESTINATION = "story-destination";

const SOURCE = "story-source";

const PASS = circleStoryGate("circle-b");

const INSIDE_PAIR = pairStoryGate("ann", "ben");

const OUTSIDE_PAIR = pairStoryGate("ann", "zed");

const STORED = memberStoryGate("ann");

const SOURCE_GATE = agentChatStoryGate("chat-1");

const SOURCE_DOC = storyDocJson(
  "Source",
  privateSection({ blockId: "src-s", gate: SOURCE_GATE }, paragraph("src1", text("Source"))),
);

const sealedState = () => {
  const ydoc = loadedDoc(schema.nodeFromJSON(SOURCE_DOC));
  const state = encodeState(ydoc);

  ydoc.destroy();

  return state;
};

interface RequestOptions {
  readonly passGate: StoryGate | null;
  readonly ops: NonEmptyReadonlyArray<StoryAgentOp>;
}

const requestOf = ({ passGate, ops }: RequestOptions): StoryWriteRequest => ({
  origin: {
    kind: "agent",
    writeId: "w-prepare",
    passGate,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops,
  durability: "applied",
});

interface PrismaFixtureOptions {
  readonly storedGates: ReadonlyArray<string>;
  readonly absorbedInto: string | null;
}

const prismaLayer = ({ storedGates, absorbedInto }: PrismaFixtureOptions) => {
  const storyLookups = vi.fn(() =>
    Effect.succeed({
      organizationId: "org-1",
      doc: { gates: storedGates.map((gate) => ({ gate })) },
    }),
  );
  const docLookups = vi.fn(() =>
    Effect.succeed({ absorbedIntoStoryId: absorbedInto, updateSeq: 1, snapshotSeq: 0 }),
  );

  return {
    storyLookups,
    docLookups,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        story: { findUnique: storyLookups },
        storyDoc: { findUnique: docLookups },
        storyDocSnapshot: { findUnique: () => Effect.succeed(null) },
        storyDocUpdate: { findMany: () => Effect.succeed([{ updateBase64: sealedState() }]) },
      } as unknown as PrismaService),
      Layer.succeed(
        StoryCollabSchema,
        StoryCollabSchema.make({ schema, fingerprint: schemaFingerprint(schema) }),
      ),
    ),
  };
};

const retireSource: StorySourceRetirer = (storyId) =>
  Effect.succeed(storyId === SOURCE ? SOURCE_DOC : storyDocJson("Other"));

const missingSource: StorySourceRetirer = (storyId) =>
  Effect.fail(new StoryNotFoundError({ storyId }));

const resetMocks = Effect.sync(() => {
  mocks.covered.clear();
  mocks.asked.length = 0;
});

describe("prepareWrite", () => {
  it.effect("resolves every gate the write could meet against the pass gate", () =>
    Effect.gen(function* () {
      yield* resetMocks;
      mocks.covered.add(INSIDE_PAIR);
      mocks.covered.add(SOURCE_GATE);

      const prisma = prismaLayer({ storedGates: [STORED, "not-a-gate"], absorbedInto: null });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: PASS,
          ops: [
            {
              _tag: "insertBlocks",
              after: "end",
              blocks: [paragraph("n1", gated("Pair", OUTSIDE_PAIR))],
              gate: INSIDE_PAIR,
            },
            {
              _tag: "insertBlocks",
              after: "end",
              blocks: [paragraph("n2", text("Pass"))],
              gate: PASS,
            },
            { _tag: "absorbStory", fromStoryId: SOURCE, gate: PASS },
          ],
        }),
        retire: retireSource,
      }).pipe(Effect.provide(prisma.layer));

      expect([...prepared.coveredGates].sort()).toEqual([INSIDE_PAIR, SOURCE_GATE].sort());
      expect(prepared.sources).toEqual([{ storyId: SOURCE, doc: SOURCE_DOC }]);
      expect(mocks.asked.map(({ audience }) => audience).sort()).toEqual(
        [INSIDE_PAIR, OUTSIDE_PAIR, SOURCE_GATE, STORED].sort(),
      );
      expect(mocks.asked.every(({ passGate }) => passGate === PASS)).toBe(true);
    }),
  );

  it.effect("resolves the gates inside rewritten segments", () =>
    Effect.gen(function* () {
      yield* resetMocks;
      mocks.covered.add(INSIDE_PAIR);

      const prisma = prismaLayer({ storedGates: [], absorbedInto: null });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: PASS,
          ops: [
            {
              _tag: "replaceSegments",
              blockId: "p1",
              expectedHash: "h",
              segments: [[gated("Pair", INSIDE_PAIR)], [gated("Outside", OUTSIDE_PAIR)]],
            },
          ],
        }),
        retire: retireSource,
      }).pipe(Effect.provide(prisma.layer));

      expect(prepared.coveredGates).toEqual([INSIDE_PAIR]);
      expect(mocks.asked.map(({ audience }) => audience).sort()).toEqual(
        [INSIDE_PAIR, OUTSIDE_PAIR].sort(),
      );
    }),
  );

  it.effect("skips coverage entirely for a pass without a gate", () =>
    Effect.gen(function* () {
      yield* resetMocks;

      const prisma = prismaLayer({ storedGates: [STORED], absorbedInto: null });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: null,
          ops: [
            {
              _tag: "insertBlocks",
              after: "end",
              blocks: [paragraph("n1", text("Note"))],
              gate: OUTSIDE_PAIR,
            },
          ],
        }),
        retire: retireSource,
      }).pipe(Effect.provide(prisma.layer));

      expect(prepared).toEqual({ coveredGates: [], sources: [] });
      expect(prisma.storyLookups).not.toHaveBeenCalled();
      expect(mocks.asked).toEqual([]);
    }),
  );

  it.effect("reads a source already retired into this destination from its sealed rows", () =>
    Effect.gen(function* () {
      yield* resetMocks;

      const prisma = prismaLayer({ storedGates: [], absorbedInto: DESTINATION });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: null,
          ops: [{ _tag: "absorbStory", fromStoryId: SOURCE, gate: null }],
        }),
        retire: missingSource,
      }).pipe(Effect.provide(prisma.layer));
      const sealed = prepared.sources.map(({ storyId, doc }) => [
        storyId,
        schema.nodeFromJSON(doc).eq(schema.nodeFromJSON(SOURCE_DOC)),
      ]);

      expect(sealed).toEqual([[SOURCE, true]]);
    }),
  );

  it.effect("leaves out a missing source retired into another story", () =>
    Effect.gen(function* () {
      yield* resetMocks;

      const prisma = prismaLayer({ storedGates: [], absorbedInto: "story-elsewhere" });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: null,
          ops: [{ _tag: "absorbStory", fromStoryId: SOURCE, gate: null }],
        }),
        retire: missingSource,
      }).pipe(Effect.provide(prisma.layer));

      expect(prepared.sources).toEqual([]);
    }),
  );

  it.effect("never retires the destination as its own source", () =>
    Effect.gen(function* () {
      yield* resetMocks;

      const retired: Array<string> = [];
      const prisma = prismaLayer({ storedGates: [], absorbedInto: null });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: requestOf({
          passGate: null,
          ops: [{ _tag: "absorbStory", fromStoryId: DESTINATION, gate: null }],
        }),
        retire: (storyId) =>
          Effect.sync(() => retired.push(storyId)).pipe(Effect.zipRight(retireSource(storyId))),
      }).pipe(Effect.provide(prisma.layer));

      expect(prepared.sources).toEqual([]);
      expect(retired).toEqual([]);
    }),
  );

  it.effect("prepares a purge write without coverage lookups or retiring a source", () =>
    Effect.gen(function* () {
      yield* resetMocks;

      const retired: Array<string> = [];
      const prisma = prismaLayer({ storedGates: [STORED], absorbedInto: null });
      const prepared = yield* prepareWrite({
        storyId: DESTINATION,
        request: {
          ...requestOf({
            passGate: null,
            ops: [
              {
                _tag: "purgeEvidence",
                refs: [{ kind: "chatMessage", id: "message-1" }],
                machineBlockIds: ["p1"],
                deletableBlockIds: ["p1"],
              },
            ],
          }),
          origin: {
            kind: "purge",
            writeId: "purge:story-destination:abc",
            passGate: null,
            revisionId: null,
            steerId: null,
            requestedByMemberId: null,
          },
        },
        retire: (storyId) =>
          Effect.sync(() => retired.push(storyId)).pipe(Effect.zipRight(retireSource(storyId))),
      }).pipe(Effect.provide(prisma.layer));

      expect(prepared).toEqual({ coveredGates: [], sources: [] });
      expect(retired).toEqual([]);
      expect(prisma.storyLookups).not.toHaveBeenCalled();
      expect(mocks.asked).toEqual([]);
    }),
  );
});

describe("absorb bookkeeping", () => {
  const absorbing = requestOf({
    passGate: null,
    ops: [
      { _tag: "absorbStory", fromStoryId: SOURCE, gate: null },
      { _tag: "absorbStory", fromStoryId: DESTINATION, gate: null },
      { _tag: "absorbStory", fromStoryId: "story-rejected", gate: null },
    ],
  });

  it("persists every write that absorbs a story before it answers", () => {
    expect(durableAbsorb(absorbing).durability).toBe("persisted");
    expect(
      durableAbsorb(
        requestOf({ passGate: null, ops: [{ _tag: "setTitle", emoji: null, title: "T" }] }),
      ).durability,
    ).toBe("applied");
  });

  it("restores only sources whose absorb didn't apply, never the destination", () => {
    const result: StoryWriteResult = {
      coreSeq: 4,
      results: [
        { _tag: "applied", opIndex: 0, blockIds: [], before: [], after: [], inverse: [] },
        { _tag: "applied", opIndex: 1, blockIds: [], before: [], after: [], inverse: [] },
        { _tag: "rejected", opIndex: 2, reason: "blockNotFound" },
      ],
    };

    expect(unabsorbedSources({ storyId: DESTINATION, request: absorbing, result })).toEqual([
      "story-rejected",
    ]);
  });
});
