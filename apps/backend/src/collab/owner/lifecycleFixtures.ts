import type {
  StoryAgentOp,
  StoryHumanEditSession,
  StoryWriteRequest,
} from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { OwnerStory } from "#collab/owner/state";
import type { OwnedStoryContext, ViewRow } from "#collab/owner/types";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { LENS_VERSION, schemaFingerprint } from "@reintersect/story-doc";
import { storyTestSchema } from "@reintersect/story-doc/testing";
import {
  Array,
  Clock,
  Deferred,
  Effect,
  FiberSet,
  HashMap,
  HashSet,
  Layer,
  MutableRef,
  Option,
  Queue,
  Ref,
} from "effect";
import * as Y from "yjs";
import { persistedCitationIndex } from "#collab/owner/citationIndex";
import { StoryEditSink } from "#collab/owner/editSink";
import { initialLedger, titleMirrorOf } from "#collab/owner/ledger";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { StoryCollabSchema } from "#collab/owner/schema";
import { makeOwnedStory } from "#collab/owner/story";
import { emptyWriteIndex } from "#collab/owner/writes";
import { encodeState, writeFragment } from "#collab/owner/yjs";
import { acquireFence, ensureStoryDoc } from "#collab/ownership/fence";
import { LeaseClock, StoryLease } from "#collab/ownership/lease";
import { ReplicaIdentity } from "#collab/ownership/replica";

const schema = storyTestSchema();

export const TEST_REPLICA_KEY = "local:test-owner";

export const TestStorySchemaLayer = Layer.succeed(
  StoryCollabSchema,
  StoryCollabSchema.make({ schema, fingerprint: schemaFingerprint(schema) }),
);

export const testReplicaLayer = (replicaKey: string) =>
  Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey }));

export const NoopStoryEditSinkLayer = Layer.succeed(
  StoryEditSink,
  StoryEditSink.of({ record: () => Effect.void, requestSearchSync: () => Effect.void }),
);

export const makeMemoryEditSink = Effect.gen(function* () {
  const recorded = yield* Ref.make(Array.empty<StoryHumanEditSession>());
  const searchSyncs = yield* Ref.make(Array.empty<string>());

  return {
    recorded,
    searchSyncs,
    service: StoryEditSink.of({
      record: (session) => Ref.update(recorded, Array.append(session)),
      requestSearchSync: (storyId) => Ref.update(searchSyncs, Array.append(storyId)),
    }),
  };
});

export const makeMemoryRoomHost = Effect.gen(function* () {
  const docs = yield* Ref.make(HashMap.empty<string, Y.Doc>());
  const closed = yield* Ref.make(Array.empty<string>());
  const clients = yield* Ref.make(HashMap.empty<string, number>());

  const open = (room: string) =>
    Effect.flatMap(Ref.get(docs), (current) =>
      Option.match(HashMap.get(current, room), {
        onSome: (doc) => Effect.succeed({ doc, release: Effect.void }),
        onNone: () =>
          Effect.sync(() => new Y.Doc()).pipe(
            Effect.tap((doc) => Ref.update(docs, HashMap.set(room, doc))),
            Effect.map((doc) => ({ doc, release: Effect.void })),
          ),
      }),
    );

  return {
    docs,
    closed,
    clients,
    docOf: (room: string) => Effect.map(Ref.get(docs), (current) => HashMap.get(current, room)),
    service: StoryRoomHost.of({
      open,
      localClients: (room) =>
        Effect.map(Ref.get(clients), (current) =>
          Option.getOrElse(HashMap.get(current, room), () => 0),
        ),
      closeClients: (room) => Ref.update(closed, Array.append(room)),
      closeAllClients: Ref.update(closed, Array.append("*")),
    }),
  };
});

export type MemoryRoomHost = Effect.Effect.Success<typeof makeMemoryRoomHost>;

export const withRoomHost = <A, E, R>(body: (host: MemoryRoomHost) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(makeMemoryRoomHost, (host) =>
    Effect.provideService(body(host), StoryRoomHost, host.service),
  );

interface WriteRequestOptions {
  readonly writeId: string;
  readonly op: StoryAgentOp;
  readonly durability: StoryWriteRequest["durability"];
}

export const writeRequest = ({ writeId, op, durability }: WriteRequestOptions) => ({
  origin: {
    kind: "agent" as const,
    writeId,
    passGate: null,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops: [op] as const,
  durability,
});

interface SeedStoryOptions {
  readonly title: string;
  readonly emoji: string | null;
}

export const seedStory = Effect.fn("test.seedStory")(function* ({
  title,
  emoji,
}: SeedStoryOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title,
      emoji,
    },
  });
  const doc = yield* ensureStoryDoc({
    storyId: story.id,
    lensVersion: LENS_VERSION,
    schemaFingerprint: schemaFingerprint(schema),
  });

  return { storyId: story.id, salt: doc.secretSalt };
});

interface SeedCoreOptions {
  readonly storyId: string;
  readonly core: Node;
}

export const seedCore = Effect.fn("test.seedCore")(function* ({ storyId, core }: SeedCoreOptions) {
  const db = yield* PrismaService;

  const updateBase64 = yield* Effect.acquireUseRelease(
    Effect.sync(() => new Y.Doc()),
    (doc) =>
      Effect.sync(() => {
        writeFragment({ doc, node: core });

        return encodeState(doc);
      }),
    (doc) => Effect.sync(() => doc.destroy()),
  );

  yield* db.storyDocUpdate.create({ data: { storyId, seq: 1, updateBase64, fenceToken: 0 } });
  yield* db.storyDoc.update({ where: { storyId }, data: { updateSeq: 1 } });
});

interface OwnStoryOptions {
  readonly storyId: string;
  readonly salt: string;
}

export const ownStory = Effect.fn("test.ownStory")(function* ({ storyId, salt }: OwnStoryOptions) {
  const lease = yield* StoryLease;
  const { replicaKey } = yield* ReplicaIdentity;

  const granted = yield* lease.acquire({ storyId, replicaKey });
  const fence = yield* acquireFence({ storyId, replicaKey });

  return yield* makeOwnedStory({
    storyId,
    salt,
    token: fence.token,
    clean: fence.clean,
    views: fence.views,
    lease: Option.getOrThrow(granted),
  });
});

export const passContext = Effect.fn("test.passContext")(function* (
  story: OwnerStory,
  rows: ReadonlyArray<ViewRow>,
) {
  const renewStart = yield* Clock.currentTimeNanos;

  const ledger = yield* Ref.make(
    initialLedger({
      story,
      lease: LeaseClock.fromRenewStart(renewStart),
      writes: emptyWriteIndex(),
      rows: HashMap.fromIterable(Array.map(rows, (row) => [row.sigHash, row] as const)),
      origins: HashMap.empty(),
      gates: [],
      title: titleMirrorOf(story.core),
      citations: persistedCitationIndex([]),
    }),
  );

  return {
    storyId: story.storyId,
    token: 1,
    replicaKey: TEST_REPLICA_KEY,
    schema,
    ledger,
    ingressDirty: MutableRef.make(HashSet.empty<string>()),
    wake: yield* Queue.dropping<void>(1),
    exit: yield* Deferred.make<"lost" | "idle">(),
    flushLock: yield* Effect.makeSemaphore(1),
    viewLock: yield* Effect.makeSemaphore(1),
    loops: yield* FiberSet.make(),
    background: yield* FiberSet.make(),
  } satisfies OwnedStoryContext;
});
