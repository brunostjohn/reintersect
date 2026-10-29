import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Context, Effect, Fiber, Layer, Option, Schema, Stream, TestServices } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { STORY_ACCESS_CHANNEL, StoryAccessChangeJsonSchema } from "#collab/auth/publish";
import {
  makeMemoryRoomHost,
  NoopStoryEditSinkLayer,
  seedCore,
  seedStory,
  TestStorySchemaLayer,
  testReplicaLayer,
} from "#collab/owner/lifecycleFixtures";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { docOf, editDoc, insertAfter, P1, P3, schema } from "#collab/owner/testFixtures";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { StoryOwnerRouter, storyOwnerRpcHandlers } from "#collab/ownership/router";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { signatureHash } from "#collab/room";
import { StoryNotFoundError } from "#collab/types";

const TestLayer = Layer.mergeAll(
  PostgresTestLayer,
  RedisTestLayer,
  TestStorySchemaLayer,
  NoopStoryEditSinkLayer,
);

const READ_ALL = { _tag: "ReadStory", request: { gates: null } } as const;

const replica = Effect.gen(function* () {
  const replicaKey = `local:${createId()}`;
  const host = yield* makeMemoryRoomHost;
  const base = Layer.mergeAll(
    StoryLease.Default,
    StoryPresence.Default,
    ReplicaRpc.DefaultWithoutDependencies,
    Layer.succeed(StoryRoomHost, host.service),
  ).pipe(Layer.provideMerge(testReplicaLayer(replicaKey)));
  const registry = StoryOwnerRegistry.DefaultWithoutDependencies.pipe(Layer.provideMerge(base));
  const context = yield* Layer.build(
    StoryOwnerRouter.DefaultWithoutDependencies.pipe(Layer.provideMerge(registry), Layer.fresh),
  );
  const handlers = yield* storyOwnerRpcHandlers.pipe(Effect.provide(context));

  yield* Context.get(context, ReplicaRpc).serve(handlers);

  return {
    host,
    router: Context.get(context, StoryOwnerRouter),
    registry: Context.get(context, StoryOwnerRegistry),
    lease: Context.get(context, StoryLease),
  };
});

const seededStory = (core: Node) =>
  Effect.gen(function* () {
    const seeded = yield* seedStory({ title: "Launch", emoji: null });

    yield* seedCore({ storyId: seeded.storyId, core });

    return seeded.storyId;
  });

const seedCircle = Effect.fn("test.seedCircle")(function* (memberIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Story circle",
      emoji: "🧭",
      slug: `story-circle-${createId()}`,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: Array.map(memberIds, (memberId) => ({ memberId, role: "member" as const })),
      },
    },
    select: { id: true },
  });

  return team.id;
});

interface AgentWriteOptions {
  readonly writeId: string;
  readonly passGate: StoryGate | null;
  readonly op: StoryAgentOp;
}

const agentWrite = ({ writeId, passGate, op }: AgentWriteOptions) => {
  const request: StoryWriteRequest = {
    origin: {
      kind: "agent",
      writeId,
      passGate,
      revisionId: null,
      steerId: null,
      requestedByMemberId: null,
    },
    ops: [op],
    durability: "applied",
  };

  return { _tag: "SubmitWrite" as const, request };
};

interface GatedNoteOptions {
  readonly writeId: string;
  readonly passGate: StoryGate | null;
  readonly gate: StoryGate | null;
}

const tagsOf = ({ results }: StoryWriteResult) =>
  Array.map(results, (outcome) => (outcome._tag === "applied" ? outcome._tag : outcome.reason));

const blockIdsOf = (blocks: ReadonlyArray<{ readonly blockId: string }>) =>
  Array.map(blocks, ({ blockId }) => blockId);

const blockTextOf = (doc: StoryNodeJson, blockId: string) =>
  Option.map(
    Array.findFirst(
      schema.nodeFromJSON(doc).children,
      (child) => child.attrs[STORY_BLOCK_ID_ATTR] === blockId,
    ),
    (child) => child.textContent,
  );

const absorbFrom = (fromStoryId: string): StoryAgentOp => ({
  _tag: "absorbStory",
  fromStoryId,
  gate: null,
});

const SOURCE_CORE = docOf(paragraph("src1", text("From the source")));

const TYPED_SOURCE = docOf(paragraph("src1", text("From the source, typed during the absorb")));

layer(TestLayer, { timeout: "180 seconds" })("story write gate and absorb", (it) => {
  it.scoped("lets a circle pass write pair content only when both people are in it", () =>
    Effect.gen(function* () {
      const owner = yield* replica;
      const circleId = yield* seedCircle([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
      const storyId = yield* seededStory(docOf(P1, P3));

      const pass = circleStoryGate(circleId);
      const insidePair = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
      const outsidePair = pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);
      const write = ({ writeId, passGate, gate }: GatedNoteOptions) =>
        owner.router.submitWrite(
          storyId,
          agentWrite({
            writeId,
            passGate,
            op: insertAfter({ after: "p1", block: paragraph(writeId, text("Note")), gate }),
          }),
        );

      const inside = yield* write({ writeId: "w-inside", passGate: pass, gate: insidePair });
      const outside = yield* write({ writeId: "w-outside", passGate: pass, gate: outsidePair });
      const ungated = yield* write({ writeId: "w-ungated", passGate: pass, gate: null });
      const unscoped = yield* write({ writeId: "w-unscoped", passGate: null, gate: outsidePair });

      expect(tagsOf(inside)).toEqual(["applied"]);
      expect(tagsOf(outside)).toEqual(["gateViolation"]);
      expect(tagsOf(ungated)).toEqual(["gateViolation"]);
      expect(tagsOf(unscoped)).toEqual(["applied"]);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("absorbs a source, then retires it so it refuses writes and room loads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      const owner = yield* replica;
      const sourceId = yield* seededStory(SOURCE_CORE);
      const destinationId = yield* seededStory(docOf(P1, P3));
      const accessChanges = yield* Effect.flatMap(
        redis.subscribe(STORY_ACCESS_CHANNEL),
        (channel) => channel.subscribe,
      );
      const sourceRevoked = yield* accessChanges.pipe(
        Stream.filterMap((message) => Schema.decodeOption(StoryAccessChangeJsonSchema)(message)),
        Stream.filter((change) => change._tag === "story" && change.storyId === sourceId),
        Stream.runHead,
        Effect.fork,
      );

      const absorbed = yield* owner.router.submitWrite(
        destinationId,
        agentWrite({ writeId: "absorb-1", passGate: null, op: absorbFrom(sourceId) }),
      );
      const read = yield* owner.router.readStory(destinationId, READ_ALL);
      const retired = yield* db.storyDoc.findUniqueOrThrow({
        where: { storyId: sourceId },
        select: { absorbedIntoStoryId: true, sealed: true },
      });
      const refusedWrite = yield* Effect.flip(
        owner.router.submitWrite(
          sourceId,
          agentWrite({
            writeId: "too-late",
            passGate: null,
            op: insertAfter({ after: "src1", block: paragraph("late1", text("Late")), gate: null }),
          }),
        ),
      );
      const refusedLoad = yield* Effect.flip(
        owner.router.loadView(sourceId, { _tag: "LoadView", room: `story/${sourceId}/v/sig@1` }),
      );

      expect(tagsOf(absorbed)).toEqual(["applied"]);
      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3", "src1"]);
      expect(retired).toEqual({ absorbedIntoStoryId: destinationId, sealed: true });
      expect(yield* Fiber.join(sourceRevoked)).toEqual(
        Option.some({ _tag: "story", storyId: sourceId }),
      );
      expect(refusedWrite).toEqual(new StoryNotFoundError({ storyId: sourceId }));
      expect(refusedLoad).toEqual(new StoryNotFoundError({ storyId: sourceId }));
      expect(yield* owner.registry.owned(sourceId)).toEqual(Option.none());
      expect(yield* owner.lease.holder(sourceId)).toEqual(Option.none());
    }).pipe(TestServices.provideLive),
  );

  it.scoped("absorbs an edit typed into the source while the absorb is starting", () =>
    Effect.gen(function* () {
      const owner = yield* replica;
      const seeded = yield* seedStory({ title: "Launch", emoji: null });

      yield* seedCore({ storyId: seeded.storyId, core: SOURCE_CORE });

      const destinationId = yield* seededStory(docOf(P1, P3));
      const source = yield* owner.registry.acquire(seeded.storyId);
      const signature = { gates: [], sigHash: signatureHash({ salt: seeded.salt, gates: [] }) };
      const view = yield* source.ensureView({ signature });

      yield* source.loadView({ room: view.room });

      const viewDoc = Option.getOrThrow(yield* owner.host.docOf(view.room));

      yield* Effect.sync(() => editDoc(viewDoc, TYPED_SOURCE));

      const absorbed = yield* owner.router.submitWrite(
        destinationId,
        agentWrite({ writeId: "absorb-typed", passGate: null, op: absorbFrom(seeded.storyId) }),
      );
      const read = yield* owner.router.readStory(destinationId, READ_ALL);

      expect(tagsOf(absorbed)).toEqual(["applied"]);
      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3", "src1"]);
      expect(blockTextOf(read.doc, "src1")).toEqual(
        Option.some("From the source, typed during the absorb"),
      );
    }).pipe(TestServices.provideLive),
  );

  it.scoped("restores a source whose absorb is refused so it stays readable", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owner = yield* replica;
      const circleId = yield* seedCircle([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
      const sourceId = yield* seededStory(SOURCE_CORE);
      const destinationId = yield* seededStory(docOf(P1, P3));

      const refused = yield* owner.router.submitWrite(
        destinationId,
        agentWrite({
          writeId: "absorb-refused",
          passGate: circleStoryGate(circleId),
          op: absorbFrom(sourceId),
        }),
      );
      const restored = yield* db.storyDoc.findUniqueOrThrow({
        where: { storyId: sourceId },
        select: { absorbedIntoStoryId: true, sealed: true },
      });
      const source = yield* owner.router.readStory(sourceId, READ_ALL);
      const destination = yield* owner.router.readStory(destinationId, READ_ALL);

      expect(tagsOf(refused)).toEqual(["gateViolation"]);
      expect(restored).toEqual({ absorbedIntoStoryId: null, sealed: true });
      expect(blockIdsOf(source.blocks)).toEqual(["src1"]);
      expect(blockIdsOf(destination.blocks)).toEqual(["p1", "p3"]);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("restores a source when its destination doesn't exist", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const owner = yield* replica;
      const sourceId = yield* seededStory(SOURCE_CORE);

      const missing = yield* Effect.flip(
        owner.router.submitWrite(
          createId(),
          agentWrite({ writeId: "absorb-nowhere", passGate: null, op: absorbFrom(sourceId) }),
        ),
      );
      const restored = yield* db.storyDoc.findUniqueOrThrow({
        where: { storyId: sourceId },
        select: { absorbedIntoStoryId: true },
      });

      expect(missing._tag).toBe("StoryNotFoundError");
      expect(restored).toEqual({ absorbedIntoStoryId: null });
    }).pipe(TestServices.provideLive),
  );

  it.scoped("applies a second absorb of a retired source without duplicating it", () =>
    Effect.gen(function* () {
      const owner = yield* replica;
      const sourceId = yield* seededStory(SOURCE_CORE);
      const destinationId = yield* seededStory(docOf(P1, P3));

      yield* owner.router.submitWrite(
        destinationId,
        agentWrite({ writeId: "absorb-first", passGate: null, op: absorbFrom(sourceId) }),
      );

      const again = yield* owner.router.submitWrite(
        destinationId,
        agentWrite({ writeId: "absorb-again", passGate: null, op: absorbFrom(sourceId) }),
      );
      const read = yield* owner.router.readStory(destinationId, READ_ALL);

      expect(tagsOf(again)).toEqual(["applied"]);
      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3", "src1"]);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("retires a source owned by another replica through its owner", () =>
    Effect.gen(function* () {
      const sourceOwner = yield* replica;
      const asker = yield* replica;
      const sourceId = yield* seededStory(SOURCE_CORE);
      const destinationId = yield* seededStory(docOf(P1, P3));

      yield* sourceOwner.registry.acquire(sourceId);

      const absorbed = yield* asker.router.submitWrite(
        destinationId,
        agentWrite({ writeId: "absorb-remote", passGate: null, op: absorbFrom(sourceId) }),
      );
      const refusedRead = yield* Effect.flip(asker.router.readStory(sourceId, READ_ALL));

      expect(tagsOf(absorbed)).toEqual(["applied"]);
      expect(yield* sourceOwner.registry.owned(sourceId)).toEqual(Option.none());
      expect(refusedRead).toEqual(new StoryNotFoundError({ storyId: sourceId }));
    }).pipe(TestServices.provideLive),
  );
});
