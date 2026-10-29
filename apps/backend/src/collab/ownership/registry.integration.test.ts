import type { MemoryRoomHost } from "#collab/owner/lifecycleFixtures";
import { expect, layer } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  Array,
  Context,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Ref,
  Scope,
  Stream,
  TestServices,
} from "effect";
import * as Y from "yjs";
import { PostgresTestLayer } from "#__test__/postgres";
import {
  makeMemoryRoomHost,
  NoopStoryEditSinkLayer,
  seedCore,
  seedStory,
  TEST_REPLICA_KEY,
  TestStorySchemaLayer,
  testReplicaLayer,
  writeRequest,
} from "#collab/owner/lifecycleFixtures";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { docOf, insertAfter, P1, P3 } from "#collab/owner/testFixtures";
import { appendWal, readWal } from "#collab/owner/wal";
import { storyOwnerEvents } from "#collab/ownership/events";
import { acquireFence } from "#collab/ownership/fence";
import { StoryLease, storyLeaseKey } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { signatureHash } from "#collab/room";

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

const USURPER = "local:usurper";

const CORE = docOf(P1, P3);

const buildRegistry = (host: MemoryRoomHost) =>
  Layer.build(
    StoryOwnerRegistry.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.succeed(StoryRoomHost, host.service)),
      Layer.fresh,
    ),
  ).pipe(Effect.map(Context.get(StoryOwnerRegistry)));

const seededStory = Effect.gen(function* () {
  const seeded = yield* seedStory({ title: "Launch", emoji: null });

  yield* seedCore({ storyId: seeded.storyId, core: CORE });

  return seeded;
});

const CLIENT = { source: "connection" };

const typedInto = (doc: Y.Doc, body: string) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, Y.encodeStateAsUpdate(doc));

  const before = Y.encodeStateVector(client);
  const p1 = Array.findFirst(
    client.getXmlFragment(STORY_FRAGMENT).toArray(),
    (child): child is Y.XmlElement =>
      child instanceof Y.XmlElement && child.getAttribute(STORY_BLOCK_ID_ATTR) === "p1",
  );
  const [content] = Option.getOrThrow(p1).toArray();

  if (content instanceof Y.XmlText) content.insert(0, body);

  const update = Y.encodeStateAsUpdate(client, before);

  client.destroy();

  return update;
};

const insertNote = (writeId: string, blockId: string) =>
  writeRequest({
    writeId,
    op: insertAfter({ after: "p1", block: paragraph(blockId, text("Note")), gate: null }),
    durability: "persisted",
  });

layer(TestLayer, { timeout: "180 seconds" })("story owner registry", (it) => {
  it.scoped("acquires a story once and serves it from memory", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const lease = yield* StoryLease;

      const host = yield* makeMemoryRoomHost;
      const registry = yield* buildRegistry(host);
      const { storyId } = yield* seededStory;
      const [first, second] = yield* Effect.all(
        [registry.acquire(storyId), registry.acquire(storyId)],
        { concurrency: "unbounded" },
      );
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(first).toBe(second);
      expect(yield* registry.owned(storyId)).toEqual(Option.some(first));
      expect(yield* lease.holder(storyId)).toEqual(Option.some(TEST_REPLICA_KEY));
      expect(doc.ownerReplicaKey).toBe(TEST_REPLICA_KEY);
      expect(doc.fenceToken).toBe(1);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("steps down when another replica fences its flush", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const host = yield* makeMemoryRoomHost;
      const registry = yield* buildRegistry(host);
      const { storyId } = yield* seededStory;
      const owned = yield* registry.acquire(storyId);

      yield* acquireFence({ storyId, replicaKey: USURPER });
      yield* runRedisCommand((redis) => redis.set(storyLeaseKey(storyId), USURPER, "PX", 60_000));

      const refused = yield* owned.submitWrite(insertNote("w-zombie", "p2")).pipe(Effect.flip);
      const steppedDown = yield* registry
        .owned(storyId)
        .pipe(
          Effect.delay(Duration.millis(50)),
          Effect.repeat({ until: Option.isNone }),
          Effect.timeout(Duration.seconds(10)),
        );
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(refused._tag).toBe("StoryNotOwnerError");
      expect(steppedDown).toEqual(Option.none());
      expect(doc.updateSeq).toBe(1);
      expect(doc.ownerReplicaKey).toBe(USURPER);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("fails a refused persisted write when another replica fences its flush", () =>
    Effect.gen(function* () {
      const host = yield* makeMemoryRoomHost;
      const registry = yield* buildRegistry(host);
      const { storyId } = yield* seededStory;
      const owned = yield* registry.acquire(storyId);

      yield* acquireFence({ storyId, replicaKey: USURPER });
      yield* runRedisCommand((redis) => redis.set(storyLeaseKey(storyId), USURPER, "PX", 60_000));

      const refused = yield* owned
        .submitWrite(
          writeRequest({
            writeId: "w-refused",
            op: {
              _tag: "replaceBlock",
              blockId: "p1",
              expectedHash: "stale-hash",
              block: paragraph("p1", text("Never")),
            },
            durability: "persisted",
          }),
        )
        .pipe(Effect.timeout(Duration.seconds(10)), Effect.flip);

      expect(refused._tag).toBe("StoryNotOwnerError");
    }).pipe(TestServices.provideLive),
  );

  it.scoped(
    "drains by sealing, trimming the log it holds, releasing the lease and closing clients",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const lease = yield* StoryLease;

        const host = yield* makeMemoryRoomHost;
        const scope = yield* Scope.make();
        const registry = yield* buildRegistry(host).pipe(Scope.extend(scope));
        const { storyId, salt } = yield* seededStory;
        const owned = yield* registry.acquire(storyId);
        const signature = { gates: [], sigHash: signatureHash({ salt, gates: [] }) };
        const view = yield* owned.ensureView({ signature });

        yield* owned.loadView({ room: view.room });

        const viewDoc = Option.getOrThrow(yield* host.docOf(view.room));
        const held = typedInto(viewDoc, "Held ");

        Y.applyUpdate(viewDoc, held, CLIENT);

        const unrelayed = typedInto(viewDoc, "Unrelayed ");

        yield* appendWal({ room: view.room, update: held });

        const unrelayedId = yield* appendWal({ room: view.room, update: unrelayed });

        yield* owned.submitWrite(insertNote("w-drain", "p2"));

        const events = yield* storyOwnerEvents;
        const released = yield* Effect.fork(Stream.runHead(events));

        yield* Scope.close(scope, Exit.void);

        const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

        expect(doc.sealed).toBe(true);
        expect(doc.ownerReplicaKey).toBeNull();
        expect(doc.updateSeq).toBeGreaterThan(1);
        expect(yield* lease.holder(storyId)).toEqual(Option.none());
        expect(Array.map(yield* readWal({ room: view.room }), ({ id }) => id)).toEqual([
          unrelayedId,
        ]);
        expect(yield* Fiber.join(released)).toEqual(
          Option.some({ _tag: "OwnerReleased", storyId }),
        );
        expect(yield* Ref.get(host.closed)).toContain("*");

        const successor = yield* buildRegistry(yield* makeMemoryRoomHost);
        const reopened = yield* successor.acquire(storyId);

        expect(yield* reopened.ensureView({ signature })).toEqual(view);
      }).pipe(TestServices.provideLive),
  );
});
