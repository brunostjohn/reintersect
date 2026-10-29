import type { StoryAgentOp } from "@reintersect/story-doc";
import type { FlushOptions, StoryCitationChange } from "#collab/types";
import { expect, layer } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Array, Effect, Exit, Layer, Option, TestServices } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import {
  NoopStoryEditSinkLayer,
  ownStory,
  seedCore,
  seedStory,
  TEST_REPLICA_KEY,
  TestStorySchemaLayer,
  testReplicaLayer,
  withRoomHost,
  writeRequest,
} from "#collab/owner/lifecycleFixtures";
import { flush } from "#collab/owner/persistence";
import { acquireFence } from "#collab/ownership/fence";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryFencedError } from "#collab/types";
import { cited } from "./citationFixtures";
import { docOf, insertAfter, P1, P3 } from "./testFixtures";

const TestLayer = Layer.mergeAll(StoryLease.Default, StoryPresence.Default).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      PostgresTestLayer,
      RedisTestLayer,
      NoopStoryEditSinkLayer,
      TestStorySchemaLayer,
      testReplicaLayer(TEST_REPLICA_KEY),
    ),
  ),
);

const OWNER_REPLICA = "local:citations-owner";

const SUCCESSOR_REPLICA = "local:citations-successor";

const row = (blockId: string, refId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  blockId,
  refKind: "chatMessage",
  refId,
});

const chat = (blockId: string, ...refIds: ReadonlyArray<string>): StoryCitationChange => ({
  blockId,
  refs: Array.map(refIds, (refId) => ({ refKind: "chatMessage", refId })),
});

const citationRows = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyCitation.findMany({
      where: { storyId },
      orderBy: [{ blockId: "asc" }, { refKind: "asc" }, { refId: "asc" }],
      select: { organizationId: true, blockId: true, refKind: true, refId: true },
    }),
  );

const persistedWrite = (writeId: string, op: StoryAgentOp) =>
  writeRequest({ writeId, op, durability: "persisted" });

interface CitationFlushOptions {
  readonly storyId: string;
  readonly token: number;
  readonly citations: ReadonlyArray<StoryCitationChange>;
}

const citationFlush = ({ storyId, token, citations }: CitationFlushOptions): FlushOptions => ({
  storyId,
  token,
  coreUpdates: [],
  memberIds: [],
  appliedWrites: [],
  views: [],
  gates: Option.none(),
  blockOrigins: [],
  citations,
  title: Option.none(),
  lastMemberEdit: Option.none(),
  seal: false,
});

layer(TestLayer, { timeout: "180 seconds" })("story citation index", (it) => {
  it.scoped("indexes an edit's citations and drops them when the block is deleted", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const seeded = yield* seedStory({ title: "Launch", emoji: null });

        yield* seedCore({ storyId: seeded.storyId, core: docOf(P1, P3) });

        const owned = yield* ownStory(seeded);

        yield* owned.submitWrite(
          persistedWrite(
            "w-cite",
            insertAfter({ after: "p1", block: cited("p2", "msg1", "msg2"), gate: null }),
          ),
        );

        const added = yield* citationRows(seeded.storyId);
        const read = yield* owned.read({ gates: null });
        const target = Option.getOrThrow(
          Array.findFirst(read.blocks, ({ blockId }) => blockId === "p2"),
        );

        yield* owned.submitWrite(
          persistedWrite("w-delete", {
            _tag: "deleteBlock",
            blockId: "p2",
            expectedHash: target.hash,
          }),
        );

        expect(added).toEqual([row("p2", "msg1"), row("p2", "msg2")]);
        expect(yield* citationRows(seeded.storyId)).toEqual([]);
      }),
    ).pipe(TestServices.provideLive),
  );

  it.scoped("rebuilds the index of a story loaded before it had citation rows", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const seeded = yield* seedStory({ title: "Launch", emoji: null });

        yield* seedCore({ storyId: seeded.storyId, core: docOf(P1, cited("p2", "msg1"), P3) });

        const owned = yield* ownStory(seeded);

        yield* owned.submitWrite(
          persistedWrite(
            "w-note",
            insertAfter({ after: "p3", block: paragraph("p4", text("Uncited note")), gate: null }),
          ),
        );

        expect(yield* citationRows(seeded.storyId)).toEqual([row("p2", "msg1")]);
      }),
    ).pipe(TestServices.provideLive),
  );

  it.effect("replaces a changed block's rows and clears a removed block's", () =>
    Effect.gen(function* () {
      const { storyId } = yield* seedStory({ title: "Launch", emoji: null });
      const { token } = yield* acquireFence({ storyId, replicaKey: OWNER_REPLICA });

      yield* flush(
        citationFlush({
          storyId,
          token,
          citations: [chat("p1", "msg1", "msg2"), chat("p2", "msg3")],
        }),
      );
      yield* flush(citationFlush({ storyId, token, citations: [chat("p1", "msg4"), chat("p2")] }));

      expect(yield* citationRows(storyId)).toEqual([row("p1", "msg4")]);
    }),
  );

  it.effect("writes no citation rows when a newer owner fenced the flush out", () =>
    Effect.gen(function* () {
      const { storyId } = yield* seedStory({ title: "Launch", emoji: null });
      const { token } = yield* acquireFence({ storyId, replicaKey: OWNER_REPLICA });

      yield* acquireFence({ storyId, replicaKey: SUCCESSOR_REPLICA });

      const exit = yield* Effect.exit(
        flush(citationFlush({ storyId, token, citations: [chat("p2", "msg1")] })),
      );

      expect(exit).toEqual(Exit.fail(new StoryFencedError({ storyId, fenceToken: token })));
      expect(yield* citationRows(storyId)).toEqual([]);
    }),
  );
});
