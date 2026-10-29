import type { StoryReaderSignature } from "#collab/auth/access";
import type { CollabActor, CollabHostContext } from "#collab/host/hocuspocus";
import type { ObserveRoomOptions } from "#collab/host/ingress";
import type { AttachRoomOptions } from "#collab/owner/types";
import type { LoadViewCommand } from "#collab/ownership/ownerRpc";
import { describe, expect, it } from "@effect/vitest";
import { Document, type onLoadDocumentPayload } from "@hocuspocus/server";
import { PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { Array, ConfigProvider, Effect, Exit, Layer, Option, Redacted } from "effect";
import * as Y from "yjs";
import { StoryAccess } from "#collab/auth/access";
import { mintStoryCollabTicket } from "#collab/auth/ticket";
import { CollabConnections } from "#collab/host/connections";
import { CollabStoryExtension } from "#collab/host/extension";
import { CollabHost, CollabRedisExtension } from "#collab/host/hocuspocus";
import { StoryIngress } from "#collab/host/ingress";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryNotOwnerError, StoryViewStaleError } from "#collab/types";

const SECRET = "collab-ticket-secret";
const REPLICA = "replica-test:extension";
const OTHER_REPLICA = "replica-test:owner";
const NEXT_REPLICA = "replica-test:next-owner";
const STORY = "story1";
const SIG = "readerSigHashAaaaaaaaa";
const EPOCH = 3;
const ROOM = `story/${STORY}/v/${SIG}@${EPOCH}`;
const CORE = `story-core/${STORY}`;
const TEAM = circleStoryGate("team1");
const ALICE: CollabActor = { memberId: "alice", organizationId: "org1", userId: "user-alice" };
const BOB: CollabActor = { memberId: "bob", organizationId: "org1", userId: "user-bob" };

interface Harness {
  readonly signature: StoryReaderSignature;
  readonly viewEpoch: number | null;
  readonly owned: boolean;
  readonly holderAt: (read: number) => Option.Option<string>;
  readonly disowning: ReadonlyArray<string>;
  readonly takenOverOnDisown: boolean;
  readonly viewState: Uint8Array;
}

interface RecordedLoad {
  readonly to: string;
  readonly command: LoadViewCommand;
}

interface Recorded {
  readonly invalidated: Array<string>;
  readonly attached: Array<AttachRoomOptions>;
  readonly acquired: Array<string>;
  readonly leaseReads: Array<number>;
  readonly loads: Array<RecordedLoad>;
  readonly observed: Array<ObserveRoomOptions>;
}

interface LoadViewCall {
  readonly to: string;
  readonly payload: { readonly command: LoadViewCommand };
}

const viewState = (filled: boolean) => {
  const doc = new Y.Doc();

  if (filled) doc.getXmlFragment(STORY_FRAGMENT).insert(0, [new Y.XmlElement("paragraph")]);

  return Y.encodeStateAsUpdate(doc);
};

const HARNESS: Harness = {
  signature: { gates: [TEAM], sigHash: SIG },
  viewEpoch: EPOCH,
  owned: false,
  holderAt: () => Option.some(OTHER_REPLICA),
  disowning: [],
  takenOverOnDisown: false,
  viewState: viewState(true),
};

const extensionLayer = (overrides: Partial<Harness>, recorded: Recorded) => {
  const harness = { ...HARNESS, ...overrides };
  const ownership = { owned: harness.owned };
  const ownedStory = {
    storyId: STORY,
    attachRoom: (options: AttachRoomOptions) => Effect.sync(() => recorded.attached.push(options)),
  };
  const host = CollabHost.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.succeed(CollabRedisExtension, CollabRedisExtension.make({ make: Effect.succeed({}) })),
    ),
  );
  const services = Layer.mergeAll(
    Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey: REPLICA })),
    Layer.succeed(StoryAccess, {
      invalidateMember: (memberId: string) =>
        Effect.sync(() => recorded.invalidated.push(memberId)),
      signature: () => Effect.succeed(harness.signature),
    } as never),
    Layer.succeed(StoryOwnerRegistry, {
      owned: () => Effect.sync(() => (ownership.owned ? Option.some(ownedStory) : Option.none())),
      acquire: (storyId: string) =>
        Effect.sync(() => {
          recorded.acquired.push(storyId);

          return ownedStory;
        }),
      draining: Effect.succeed(false),
    } as never),
    Layer.succeed(ReplicaRpc, {
      call: ({ to, payload }: LoadViewCall) =>
        Effect.suspend(() => {
          recorded.loads.push({ to, command: payload.command });

          if (!Array.contains(harness.disowning, to)) {
            return Effect.succeed({ state: harness.viewState });
          }

          ownership.owned = ownership.owned || harness.takenOverOnDisown;

          return Effect.fail(new StoryNotOwnerError({ storyId: STORY }));
        }),
    } as never),
    Layer.succeed(StoryLease, {
      holder: () =>
        Effect.sync(() => {
          const read = recorded.leaseReads.length;

          recorded.leaseReads.push(read);

          return harness.holderAt(read);
        }),
    } as never),
    Layer.succeed(StoryPresence, { heartbeat: () => Effect.void } as never),
    Layer.succeed(PrismaService, {
      story: { count: () => Effect.succeed(0) },
      storyView: {
        findUnique: () =>
          Effect.succeed(harness.viewEpoch === null ? null : { epoch: harness.viewEpoch }),
      },
      user: {
        findUnique: () =>
          Effect.succeed({ name: "Alice Doe", firstName: null, lastName: null, image: null }),
      },
    } as never),
    Layer.succeed(
      StoryIngress,
      StoryIngress.make({
        observe: (options: ObserveRoomOptions) =>
          Effect.sync(() => {
            recorded.observed.push(options);
          }),
      }),
    ),
    CollabConnections.Default,
    StoryCollabSchema.Default,
  );

  return CollabStoryExtension.Default.pipe(Layer.provideMerge(host), Layer.provideMerge(services));
};

const recording = (): Recorded => ({
  invalidated: [],
  attached: [],
  acquired: [],
  leaseReads: [],
  loads: [],
  observed: [],
});

const withSecret = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STORY_COLLAB_TICKET_SECRET", SECRET]])),
);

interface TicketOptions {
  readonly fingerprint: string;
  readonly room?: string;
  readonly actor?: CollabActor;
  readonly now?: number;
}

const ticket = ({ fingerprint, room = ROOM, actor = ALICE, now = 0 }: TicketOptions) =>
  mintStoryCollabTicket({
    secret: Redacted.make(SECRET),
    now,
    storyId: STORY,
    memberId: actor.memberId,
    organizationId: actor.organizationId,
    userId: actor.userId,
    room,
    schemaFingerprint: fingerprint,
  }).token;

interface AuthenticateOptions {
  readonly token: string;
  readonly documentName?: string;
  readonly actor?: CollabActor;
}

const authenticate = ({ token, documentName = ROOM, actor = ALICE }: AuthenticateOptions) =>
  Effect.gen(function* () {
    const extension = yield* CollabStoryExtension;
    const { instance } = yield* CollabHost;

    return yield* Effect.exit(
      extension.authenticate({
        context: { actor },
        documentName,
        instance,
        requestHeaders: new Headers(),
        requestParameters: new URLSearchParams(),
        request: new Request("http://localhost/collab"),
        socketId: "socket1",
        token,
        connectionConfig: { readOnly: false, isAuthenticated: false },
        providerVersion: null,
      }),
    );
  });

const load = (documentName: string, document: Document) =>
  Effect.gen(function* () {
    const extension = yield* CollabStoryExtension;
    const { instance } = yield* CollabHost;

    const payload: onLoadDocumentPayload<CollabHostContext> = {
      context: {} as CollabHostContext,
      document,
      documentName,
      instance,
      requestHeaders: new Headers(),
      requestParameters: new URLSearchParams(),
      socketId: "direct",
      connectionConfig: { readOnly: false, isAuthenticated: true },
    };

    return yield* Effect.exit(extension.load(payload));
  });

const stale = (documentName: string, storyId = STORY) =>
  Exit.fail(new StoryViewStaleError({ storyId, room: documentName }));

describe("CollabStoryExtension.authenticate", () => {
  it.scoped("accepts a fresh ticket for the reader's current view and returns the reader", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      const exit = yield* authenticate({ token: ticket({ fingerprint }) });

      expect(exit).toEqual(
        Exit.succeed({
          storyId: STORY,
          memberId: ALICE.memberId,
          organizationId: ALICE.organizationId,
          sigHash: SIG,
          gates: [TEAM],
          room: ROOM,
          presence: { name: "Alice Doe", avatarUrl: null },
        }),
      );
      expect(recorded.invalidated).toEqual([ALICE.memberId]);
    }).pipe(withSecret, Effect.provide(extensionLayer({}, recorded)));
  });

  it.scoped("rejects a reader whose signature moved to another view", () =>
    Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      expect(yield* authenticate({ token: ticket({ fingerprint }) })).toEqual(stale(ROOM));
    }).pipe(
      withSecret,
      Effect.provide(
        extensionLayer(
          { signature: { gates: [], sigHash: "otherSigHashAaaaaaaaaa" } },
          recording(),
        ),
      ),
    ),
  );

  it.scoped("rejects a room whose epoch was bumped or whose view row is gone", () =>
    Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      const bumped = yield* authenticate({ token: ticket({ fingerprint }) }).pipe(
        Effect.provide(extensionLayer({ viewEpoch: EPOCH + 1 }, recording())),
      );
      const missing = yield* authenticate({ token: ticket({ fingerprint }) }).pipe(
        Effect.provide(extensionLayer({ viewEpoch: null }, recording())),
      );

      expect(bumped).toEqual(stale(ROOM));
      expect(missing).toEqual(stale(ROOM));
    }).pipe(withSecret, Effect.provide(StoryCollabSchema.Default)),
  );

  it.scoped("rejects a ticket minted for another member, room, schema or time", () =>
    Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      const valid = ticket({ fingerprint });

      expect(yield* authenticate({ token: valid, actor: BOB })).toEqual(stale(ROOM));
      expect(
        yield* authenticate({ token: ticket({ fingerprint, room: `story/${STORY}/v/${SIG}@9` }) }),
      ).toEqual(stale(ROOM));
      expect(yield* authenticate({ token: ticket({ fingerprint: "outdated" }) })).toEqual(
        stale(ROOM),
      );
      expect(yield* authenticate({ token: ticket({ fingerprint, now: -200_000 }) })).toEqual(
        stale(ROOM),
      );
      expect(yield* authenticate({ token: `${valid}x` })).toEqual(stale(ROOM));
    }).pipe(withSecret, Effect.provide(extensionLayer({}, recording()))),
  );

  it.scoped("never authenticates a core document name", () =>
    Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      expect(
        yield* authenticate({ token: ticket({ fingerprint, room: CORE }), documentName: CORE }),
      ).toEqual(stale(CORE, ""));
    }).pipe(withSecret, Effect.provide(extensionLayer({}, recording()))),
  );

  it.scoped("refuses the room, never dies, without a ticket secret", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;

      expect(yield* authenticate({ token: ticket({ fingerprint }) })).toEqual(stale(ROOM));
      expect(recorded.invalidated).toEqual([]);
    }).pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      Effect.provide(extensionLayer({}, recorded)),
    );
  });
});

describe("CollabStoryExtension.load", () => {
  it.scoped("attaches the owner's direct connection without reading its empty context", () => {
    const recorded = recording();
    const document = new Document(ROOM);

    return Effect.gen(function* () {
      expect(yield* load(ROOM, document)).toEqual(Exit.void);
      expect(recorded.attached).toStrictEqual([{ room: ROOM, doc: document }]);
      expect(recorded.loads).toEqual([]);
      expect(recorded.observed).toStrictEqual([{ storyId: STORY, room: ROOM, document }]);
    }).pipe(Effect.provide(extensionLayer({ owned: true, viewState: viewState(false) }, recorded)));
  });

  it.scoped("takes over a story whose lease this replica already holds", () => {
    const recorded = recording();
    const document = new Document(ROOM);

    return Effect.gen(function* () {
      expect(yield* load(ROOM, document)).toEqual(Exit.void);
      expect(recorded.acquired).toEqual([STORY]);
      expect(recorded.attached).toStrictEqual([{ room: ROOM, doc: document }]);
    }).pipe(Effect.provide(extensionLayer({ holderAt: () => Option.some(REPLICA) }, recorded)));
  });

  it.scoped("applies the owner's view state under the load origin on another replica", () => {
    const recorded = recording();
    const document = new Document(ROOM);
    const origins: Array<unknown> = [];

    document.on("update", (_update: Uint8Array, origin: unknown) => origins.push(origin));

    return Effect.gen(function* () {
      expect(yield* load(ROOM, document)).toEqual(Exit.void);
      expect(recorded.loads).toStrictEqual([
        { to: OTHER_REPLICA, command: { _tag: "LoadView", room: ROOM } },
      ]);
      expect(document.getXmlFragment(STORY_FRAGMENT).length).toBe(1);
      expect(origins).toEqual([LOAD_ORIGIN]);
      expect(recorded.observed).toStrictEqual([{ storyId: STORY, room: ROOM, document }]);
    }).pipe(Effect.provide(extensionLayer({}, recorded)));
  });

  it.scoped("refuses to serve an empty view from the owner", () =>
    Effect.gen(function* () {
      const document = new Document(ROOM);

      expect(yield* load(ROOM, document)).toEqual(stale(ROOM));
    }).pipe(Effect.provide(extensionLayer({ viewState: viewState(false) }, recording()))),
  );

  it.scoped("refuses a load while no replica owns the story", () =>
    Effect.gen(function* () {
      expect(yield* load(ROOM, new Document(ROOM))).toEqual(stale(ROOM));
    }).pipe(Effect.provide(extensionLayer({ holderAt: () => Option.none() }, recording()))),
  );

  it.scoped("attaches locally when this replica takes the story over mid-load", () => {
    const recorded = recording();
    const document = new Document(ROOM);

    return Effect.gen(function* () {
      expect(yield* load(ROOM, document)).toEqual(Exit.void);
      expect(Array.map(recorded.loads, ({ to }) => to)).toEqual([OTHER_REPLICA]);
      expect(recorded.attached).toStrictEqual([{ room: ROOM, doc: document }]);
      expect(document.getXmlFragment(STORY_FRAGMENT).length).toBe(0);
    }).pipe(
      Effect.provide(
        extensionLayer({ disowning: [OTHER_REPLICA], takenOverOnDisown: true }, recorded),
      ),
    );
  });

  it.scoped("follows the lease to the next owner once when the first disowns the room", () => {
    const recorded = recording();
    const document = new Document(ROOM);

    return Effect.gen(function* () {
      expect(yield* load(ROOM, document)).toEqual(Exit.void);
      expect(Array.map(recorded.loads, ({ to }) => to)).toEqual([OTHER_REPLICA, NEXT_REPLICA]);
      expect(document.getXmlFragment(STORY_FRAGMENT).length).toBe(1);
    }).pipe(
      Effect.provide(
        extensionLayer(
          {
            disowning: [OTHER_REPLICA],
            holderAt: (read) => Option.some(read === 0 ? OTHER_REPLICA : NEXT_REPLICA),
          },
          recorded,
        ),
      ),
    );
  });

  it.scoped("refuses the load after the owner disowns the room twice", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      expect(yield* load(ROOM, new Document(ROOM))).toEqual(stale(ROOM));
      expect(Array.map(recorded.loads, ({ to }) => to)).toEqual([OTHER_REPLICA, OTHER_REPLICA]);
      expect(recorded.attached).toEqual([]);
      expect(recorded.observed).toEqual([]);
    }).pipe(Effect.provide(extensionLayer({ disowning: [OTHER_REPLICA] }, recorded)));
  });

  it.scoped("never loads a core document name", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      expect(yield* load(CORE, new Document(CORE))).toEqual(stale(CORE, ""));
      expect(recorded.attached).toEqual([]);
      expect(recorded.loads).toEqual([]);
    }).pipe(Effect.provide(extensionLayer({ owned: true }, recorded)));
  });
});

describe("CollabStoryExtension.connected", () => {
  it.scoped("registers an authenticated connection until it closes", () => {
    const closers: Array<() => void> = [];
    const connection = {
      document: { name: ROOM, hasConnection: () => true },
      onClose: (callback: () => void) => {
        closers.push(callback);

        return connection;
      },
    };

    return Effect.gen(function* () {
      const extension = yield* CollabStoryExtension;
      const connections = yield* CollabConnections;

      yield* extension.connected({
        connection,
        context: { actor: ALICE, memberId: ALICE.memberId, gates: [TEAM] },
      } as never);

      expect(yield* connections.list(ROOM)).toStrictEqual([
        { connection, memberId: ALICE.memberId, gates: [TEAM] },
      ]);

      for (const close of closers) close();

      expect(yield* connections.list(ROOM)).toEqual([]);
    }).pipe(Effect.provide(extensionLayer({}, recording())));
  });
});
