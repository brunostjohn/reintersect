import type { Node } from "@tiptap/pm/model";
import { expect, layer } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { LENS_VERSION, STORY_FRAGMENT } from "@reintersect/story-doc";
import { paragraph, text } from "@reintersect/story-doc/testing";
import {
  Array,
  Duration,
  Effect,
  Either,
  Fiber,
  HashMap,
  Layer,
  Option,
  Ref,
  Stream,
  TestClock,
  TestServices,
} from "effect";
import * as Y from "yjs";
import { PostgresTestLayer } from "#__test__/postgres";
import { STORY_COLLAB_REPLAY_TAIL_DELAY } from "#collab/config";
import {
  NoopStoryEditSinkLayer,
  ownStory,
  passContext,
  seedCore,
  seedStory,
  TEST_REPLICA_KEY,
  TestStorySchemaLayer,
  testReplicaLayer,
  withRoomHost,
} from "#collab/owner/lifecycleFixtures";
import { loadCore } from "#collab/owner/persistence";
import { replayUnclean } from "#collab/owner/replay";
import { ownerStory } from "#collab/owner/state";
import { foldReplayTails } from "#collab/owner/tail";
import { takeOver } from "#collab/owner/takeover";
import { appendWal, readWal } from "#collab/owner/wal";
import { decodeUpdate, encodeUpdate, readFragment, writeFragment } from "#collab/owner/yjs";
import { storyOwnerEvents } from "#collab/ownership/events";
import { acquireFence } from "#collab/ownership/fence";
import { LeaseClock, StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { encodeStoryRoom, signatureHash } from "#collab/room";
import { docOf, P1, P3, schema } from "./testFixtures";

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

const DEAD_REPLICA = "local:takeover-dead";

const SUCCESSOR = "local:takeover-successor";

const CORE = docOf(P1, P3);

const typedP1 = (body: string) => paragraph("p1", text(body));

const TYPED = docOf(typedP1("Public plan, typed before the crash"), P3);

const LATE = docOf(typedP1("Public plan, typed during the handoff"), P3);

const ACTIVE_AT = new Date("2026-10-01T00:00:00.000Z");

const stateOf = (node: Node) => {
  const doc = new Y.Doc();

  writeFragment({ doc, node });

  return Y.encodeStateAsUpdate(doc);
};

const clientEdit = (client: Y.Doc, node: Node) => {
  const before = Y.encodeStateVector(client);

  writeFragment({ doc: client, node });

  return Y.encodeStateAsUpdate(client, before);
};

const clientOf = (state: Uint8Array) => {
  const client = new Y.Doc();

  Y.applyUpdate(client, state);

  return client;
};

const readState = (stateBase64: string | null) => {
  const doc = new Y.Doc();

  Y.applyUpdate(doc, Either.getOrThrow(decodeUpdate(stateBase64 ?? "")));

  return Either.getOrThrow(readFragment({ doc, schema }));
};

const persistedCore = (storyId: string) =>
  Effect.map(loadCore({ storyId }), ({ ydoc }) =>
    Either.getOrThrow(readFragment({ doc: ydoc, schema })),
  );

interface SeedViewOptions {
  readonly storyId: string;
  readonly salt: string;
  readonly epoch: number;
}

const seedView = Effect.fn("test.seedView")(function* ({ storyId, salt, epoch }: SeedViewOptions) {
  const db = yield* PrismaService;

  const sigHash = signatureHash({ salt, gates: [] });
  const state = stateOf(CORE);

  yield* db.storyView.create({
    data: {
      storyId,
      signatureHash: sigHash,
      gates: [],
      epoch,
      stateBase64: encodeUpdate(state),
      base: CORE.toJSON(),
      coreSeq: 1,
      lensVersion: LENS_VERSION,
      fenceToken: 0,
      lastActiveAt: ACTIVE_AT,
    },
  });
  yield* db.storyDoc.update({ where: { storyId }, data: { nextViewEpoch: epoch + 1 } });

  return { sigHash, state, oldRoom: encodeStoryRoom({ storyId, sigHash, epoch }) };
});

const seededStory = Effect.gen(function* () {
  const seeded = yield* seedStory({ title: "Launch", emoji: null });

  yield* seedCore({ storyId: seeded.storyId, core: CORE });

  const view = yield* seedView({ ...seeded, epoch: 1 });

  return { ...seeded, ...view };
});

const crashedOwner = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seededStory;
  const client = clientOf(seeded.state);

  yield* db.storyDoc.update({ where: { storyId: seeded.storyId }, data: { sealed: false } });
  yield* appendWal({ room: seeded.oldRoom, update: clientEdit(client, TYPED) });

  return { ...seeded, client };
});

const unknownNode = (client: Y.Doc, nodeName: string) => {
  const before = Y.encodeStateVector(client);

  client.getXmlFragment(STORY_FRAGMENT).insert(1, [new Y.XmlElement(nodeName)]);

  return Y.encodeStateAsUpdate(client, before);
};

const viewFragment = (stateBase64: string | null) => {
  const doc = new Y.Doc();

  Y.applyUpdate(doc, Either.getOrThrow(decodeUpdate(stateBase64 ?? "")));

  return doc.getXmlFragment(STORY_FRAGMENT);
};

const fragmentText = (stateBase64: string | null) => viewFragment(stateBase64).toString();

const fragmentNodeNames = (stateBase64: string | null) =>
  Array.filterMap(viewFragment(stateBase64).toArray(), (child) =>
    child instanceof Y.XmlElement ? Option.some(child.nodeName) : Option.none(),
  );

const heldOwner = Effect.gen(function* () {
  const crashed = yield* crashedOwner;

  yield* appendWal({
    room: crashed.oldRoom,
    update: unknownNode(crashed.client, "pollFromTheFuture"),
  });

  return crashed;
});

interface TakeOverAsOptions {
  readonly storyId: string;
  readonly salt: string;
  readonly replicaKey: string;
}

const takeOverAs = Effect.fn("test.takeOverAs")(function* ({
  storyId,
  salt,
  replicaKey,
}: TakeOverAsOptions) {
  const fence = yield* acquireFence({ storyId, replicaKey });
  const taken = yield* takeOver({
    storyId,
    token: fence.token,
    clean: fence.clean,
    salt,
    views: fence.views,
  });

  return { fence, taken };
});

const replayOnly = Effect.fn("test.replayOnly")(function* ({
  storyId,
  salt,
  replicaKey,
}: TakeOverAsOptions) {
  const fence = yield* acquireFence({ storyId, replicaKey });
  const loaded = yield* loadCore({ storyId });
  const story = ownerStory({
    storyId,
    schema,
    salt,
    coreDoc: loaded.ydoc,
    core: Either.getOrThrow(readFragment({ doc: loaded.ydoc, schema })),
    coreSeq: loaded.updateSeq,
  });
  return yield* replayUnclean({
    story,
    token: fence.token,
    views: fence.views,
    origins: HashMap.empty(),
  });
});

const viewRow = (storyId: string, sigHash: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyView.findUniqueOrThrow({
      where: { storyId_signatureHash: { storyId, signatureHash: sigHash } },
    }),
  );

layer(TestLayer, { timeout: "180 seconds" })("story takeover", (it) => {
  it.scoped("keeps view epochs and persisted state on a clean takeover", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId, salt, sigHash } = yield* seededStory;
      const { fence, taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const rows = yield* db.storyView.findMany({ where: { storyId } });

      expect(fence.clean).toBe(true);
      expect(taken.empty).toBe(false);
      expect(taken.tails).toEqual([]);
      expect(taken.story.core.eq(CORE)).toBe(true);
      expect(Array.map(taken.rows, (row) => [row.sigHash, row.epoch])).toEqual([[sigHash, 1]]);
      expect(Array.every(taken.rows, ({ persisted }) => Option.isSome(persisted))).toBe(true);
      expect(Array.map(rows, ({ epoch }) => epoch)).toEqual([1]);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("replays each room's log at its old epoch, then bumps the epoch once", () =>
    Effect.gen(function* () {
      const { storyId, salt, sigHash, oldRoom } = yield* crashedOwner;

      const events = yield* storyOwnerEvents;
      const stale = yield* Effect.fork(Stream.runHead(events));
      const { fence, taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const row = yield* viewRow(storyId, sigHash);

      expect(fence.clean).toBe(false);
      expect(taken.story.core.eq(TYPED)).toBe(true);
      expect((yield* persistedCore(storyId)).eq(TYPED)).toBe(true);
      expect(row.epoch).toBe(2);
      expect(readState(row.stateBase64).eq(TYPED)).toBe(true);
      expect(Array.map(taken.rows, ({ epoch }) => epoch)).toEqual([2]);
      expect(Array.map(taken.tails, ({ room }) => room)).toEqual([oldRoom]);
      expect(yield* Fiber.join(stale)).toEqual(Option.some({ _tag: "RoomsStale", storyId }));
      expect(yield* readWal({ room: oldRoom })).toHaveLength(1);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("loses nothing when the new owner dies right after acquiring the fence", () =>
    Effect.gen(function* () {
      const { storyId, salt, sigHash } = yield* crashedOwner;

      yield* acquireFence({ storyId, replicaKey: DEAD_REPLICA });

      const { taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const row = yield* viewRow(storyId, sigHash);

      expect(taken.story.core.eq(TYPED)).toBe(true);
      expect((yield* persistedCore(storyId)).eq(TYPED)).toBe(true);
      expect(row.epoch).toBe(2);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("folds once when the new owner dies between its replay flush and the bump", () =>
    Effect.gen(function* () {
      const { storyId, salt, sigHash } = yield* crashedOwner;

      const replayed = yield* replayOnly({ storyId, salt, replicaKey: DEAD_REPLICA });
      const unbumped = yield* viewRow(storyId, sigHash);

      expect(replayed.story.core.eq(TYPED)).toBe(true);
      expect(unbumped.epoch).toBe(1);

      const { taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const row = yield* viewRow(storyId, sigHash);

      expect(taken.story.core.eq(TYPED)).toBe(true);
      expect((yield* persistedCore(storyId)).eq(TYPED)).toBe(true);
      expect(row.epoch).toBe(2);
      expect(readState(row.stateBase64).eq(TYPED)).toBe(true);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("bumps epochs without inventing content when the log is empty", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId, salt, sigHash } = yield* seededStory;

      yield* db.storyDoc.update({ where: { storyId }, data: { sealed: false } });

      const { taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const row = yield* viewRow(storyId, sigHash);
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(taken.story.core.eq(CORE)).toBe(true);
      expect(row.epoch).toBe(2);
      expect(readState(row.stateBase64).eq(CORE)).toBe(true);
      expect(doc.updateSeq).toBe(1);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("moves a view it couldn't fold during replay to the new epoch with its copy", () =>
    Effect.gen(function* () {
      const { storyId, salt, sigHash } = yield* heldOwner;
      const { taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });
      const row = yield* viewRow(storyId, sigHash);

      expect(taken.story.core.eq(CORE)).toBe(true);
      expect((yield* persistedCore(storyId)).eq(CORE)).toBe(true);
      expect(row.epoch).toBe(2);
      expect(fragmentText(row.stateBase64)).toContain("typed before the crash");
      expect(fragmentNodeNames(row.stateBase64)).toContain("pollFromTheFuture");
      expect(schema.nodeFromJSON(row.base).eq(CORE)).toBe(true);
      expect(Array.map(taken.tails, ({ view }) => Option.isSome(view.heldBase))).toEqual([true]);
    }).pipe(TestServices.provideLive),
  );

  it.scoped(
    "moves late edits of a held view into its new room instead of dropping them",
    () =>
      withRoomHost(() =>
        Effect.gen(function* () {
          const { storyId, salt, sigHash, oldRoom, client } = yield* heldOwner;

          yield* ownStory({ storyId, salt });
          yield* appendWal({ room: oldRoom, update: unknownNode(client, "lateFromTheFuture") });

          const row = yield* viewRow(storyId, sigHash).pipe(
            Effect.delay(Duration.millis(250)),
            Effect.repeat({
              until: ({ stateBase64 }) =>
                Array.contains(fragmentNodeNames(stateBase64), "lateFromTheFuture"),
            }),
            Effect.timeout(Duration.seconds(20)),
          );

          expect(row.epoch).toBe(2);
          expect(fragmentNodeNames(row.stateBase64)).toContain("pollFromTheFuture");
          expect(fragmentText(row.stateBase64)).toContain("typed before the crash");
          expect((yield* persistedCore(storyId)).eq(CORE)).toBe(true);
        }),
      ).pipe(TestServices.provideLive),
    { timeout: 40_000 },
  );

  it.scoped(
    "folds edits that reach the old room after the replay once its clients have moved",
    () =>
      withRoomHost(() =>
        Effect.gen(function* () {
          const { storyId, salt, oldRoom, client } = yield* crashedOwner;

          const owned = yield* ownStory({ storyId, salt });

          yield* appendWal({ room: oldRoom, update: clientEdit(client, LATE) });

          const late = yield* persistedCore(storyId).pipe(
            Effect.delay(Duration.millis(250)),
            Effect.repeat({ until: (core) => core.eq(LATE) }),
            Effect.timeout(Duration.seconds(20)),
          );
          const read = yield* owned.read({ gates: null });

          expect(late.eq(LATE)).toBe(true);
          expect(schema.nodeFromJSON(read.doc).eq(LATE)).toBe(true);
          expect((yield* readWal({ room: oldRoom })).length).toBeLessThanOrEqual(1);
        }),
      ).pipe(TestServices.provideLive),
    { timeout: 40_000 },
  );

  it.scoped("keeps every entry that reaches the old room after the tail was read", () =>
    withRoomHost(() =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        const { storyId, salt, oldRoom, client } = yield* crashedOwner;
        const { fence, taken } = yield* takeOverAs({ storyId, salt, replicaKey: SUCCESSOR });

        yield* appendWal({ room: oldRoom, update: clientEdit(client, LATE) });

        const afterRead = [
          clientEdit(client, docOf(typedP1("Public plan, typed after the tail read"), P3)),
          clientEdit(client, docOf(typedP1("Public plan, typed again after the read"), P3)),
        ];
        const raced = yield* Ref.make(Array.empty<string>());
        const appendAfterRead = Ref.get(raced).pipe(
          Effect.flatMap((ids) =>
            Effect.forEach(afterRead, (update) => appendWal({ room: oldRoom, update })).pipe(
              Effect.flatMap((appended) => Ref.set(raced, appended)),
              Effect.provideService(RedisClientService, redis),
              Effect.when(() => !Array.isNonEmptyReadonlyArray(ids)),
            ),
          ),
        );
        const racingRedis = {
          ...redis,
          stream: {
            ...redis.stream,
            xrange: (options: Parameters<typeof redis.stream.xrange>[0]) =>
              redis.stream.xrange(options).pipe(Effect.tap(() => appendAfterRead)),
          },
        };
        const context = yield* passContext(taken.story, taken.rows);

        yield* Ref.update(context.ledger, (ledger) => ({
          ...ledger,
          lease: LeaseClock.fromRenewStart(Duration.unsafeToNanos(STORY_COLLAB_REPLAY_TAIL_DELAY)),
        }));

        const folding = yield* Effect.fork(
          foldReplayTails({ ...context, token: fence.token }, taken.tails).pipe(
            Effect.provideService(RedisClientService, racingRedis as never),
          ),
        );

        yield* TestClock.adjust(STORY_COLLAB_REPLAY_TAIL_DELAY);
        yield* Fiber.join(folding);

        expect((yield* persistedCore(storyId)).eq(LATE)).toBe(true);
        expect(Array.map(yield* readWal({ room: oldRoom }), ({ id }) => id)).toEqual(
          yield* Ref.get(raced),
        );
        expect(yield* Ref.get(raced)).toHaveLength(2);
      }),
    ),
  );
});
