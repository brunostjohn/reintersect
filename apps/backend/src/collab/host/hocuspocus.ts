import type { CollabContext } from "#collab/types";
import { Redis } from "@hocuspocus/extension-redis";
import {
  type connectedPayload,
  Document,
  type Extension,
  Hocuspocus,
  type onAuthenticatePayload,
  type onChangePayload,
  type onDisconnectPayload,
  type onLoadDocumentPayload,
  type WebSocketLike,
} from "@hocuspocus/server";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { Duration, Effect, Either, identity, Option, pipe, Ref, Runtime, Schema } from "effect";
import * as Y from "yjs";
import { STORY_VIEW_STALE_REASON } from "#collab/clientContract";
import { STORY_COLLAB_REDIS_INITIAL_SYNC_TIMEOUT_MS } from "#collab/config";
import { bindConnectionAwareness } from "#collab/host/awarenessIdentity";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { StoryRoomSchema } from "#collab/room";
import { StoryViewStaleError } from "#collab/types";

export const COLLAB_REDIS_PREFIX = "reintersect::collab";

const STORY_EXTENSION_NAME = "reintersect-story";
const YJS_PROBE_DOCUMENT = "collab-yjs-probe";
const YJS_PROBE_FRAGMENT = "probe";
const YJS_PROBE_NODE = "paragraph";
const HOST_DESTROY_TIMEOUT = Duration.seconds(5);

export interface CollabActor {
  readonly memberId: string;
  readonly organizationId: string;
  readonly userId: string;
}

export interface CollabSocketContext {
  readonly actor: CollabActor;
}

export interface CollabPresence {
  readonly name: string;
  readonly avatarUrl: string | null;
}

export interface CollabAuthenticated extends CollabContext {
  readonly presence: CollabPresence;
}

export type CollabHostContext = CollabSocketContext & Partial<CollabAuthenticated>;

export interface CollabConnectOptions {
  readonly ws: WebSocketLike;
  readonly request: Request;
  readonly context: CollabSocketContext;
}

export interface CollabStoryHooks {
  readonly authenticate: (
    payload: onAuthenticatePayload<CollabHostContext>,
  ) => Effect.Effect<CollabAuthenticated, StoryViewStaleError>;
  readonly load: (
    payload: onLoadDocumentPayload<CollabHostContext>,
  ) => Effect.Effect<void, StoryViewStaleError>;
  readonly connected: (payload: connectedPayload<CollabHostContext>) => Effect.Effect<void>;
  readonly change: (payload: onChangePayload<CollabHostContext>) => Effect.Effect<void>;
  readonly disconnect: (payload: onDisconnectPayload<CollabHostContext>) => Effect.Effect<void>;
}

export class CollabYjsInstanceError extends Schema.TaggedError<CollabYjsInstanceError>()(
  "CollabYjsInstanceError",
  { copy: Schema.Literal("hocuspocus", "y-tiptap") },
) {}

export const staleRoom = (documentName: string) =>
  new StoryViewStaleError({
    storyId: pipe(
      Schema.decodeUnknownOption(StoryRoomSchema)(documentName),
      Option.map(({ storyId }) => storyId),
      Option.getOrElse(() => ""),
    ),
    room: documentName,
  });

export class CollabRedisExtension extends Effect.Service<CollabRedisExtension>()(
  "@reintersect/backend/collab/CollabRedisExtension",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      return {
        make: Effect.sync(
          (): Extension =>
            new Redis({
              redis: redis.getConnection,
              prefix: COLLAB_REDIS_PREFIX,
              awaitInitialSyncTimeout: STORY_COLLAB_REDIS_INITIAL_SYNC_TIMEOUT_MS,
            }),
        ),
      };
    }),
  },
) {}

const assertSingleYjs = Effect.acquireUseRelease(
  Effect.sync(() => new Document(YJS_PROBE_DOCUMENT)),
  (probe) =>
    Effect.gen(function* () {
      const fragment = probe.getXmlFragment(YJS_PROBE_FRAGMENT);

      if (!(fragment instanceof Y.XmlFragment)) {
        return yield* new CollabYjsInstanceError({ copy: "hocuspocus" });
      }

      yield* Effect.try({
        try: () => fragment.insert(0, [new Y.XmlElement(YJS_PROBE_NODE)]),
        catch: () => new CollabYjsInstanceError({ copy: "hocuspocus" }),
      });
      yield* Effect.try({
        try: () => yXmlFragmentToProsemirrorJSON(fragment),
        catch: () => new CollabYjsInstanceError({ copy: "y-tiptap" }),
      });
    }),
  (probe) => Effect.sync(() => probe.destroy()),
);

const destroyHost = (instance: Hocuspocus<CollabHostContext>) =>
  Effect.sync(() => {
    instance.closeConnections();
    instance.flushPendingStores();
  }).pipe(
    Effect.zipRight(Effect.tryPromise(() => instance.hooks("onDestroy", { instance }))),
    Effect.timeout(HOST_DESTROY_TIMEOUT),
    Effect.catchTags({
      UnknownException: () => Effect.logWarning("Collab host extensions failed to shut down"),
      TimeoutException: () => Effect.logWarning("Collab host shutdown timed out"),
    }),
  );

export class CollabHost extends Effect.Service<CollabHost>()(
  "@reintersect/backend/collab/CollabHost",
  {
    scoped: Effect.gen(function* () {
      const redisExtension = yield* CollabRedisExtension;
      const { replicaKey } = yield* ReplicaIdentity;
      const runtime = yield* Effect.runtime<never>();

      yield* assertSingleYjs;

      const installed = yield* Ref.make(Option.none<CollabStoryHooks>());

      const guarded = <A>(
        documentName: string,
        run: (hooks: CollabStoryHooks) => Effect.Effect<A, StoryViewStaleError>,
      ) =>
        Ref.get(installed)
          .pipe(
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.fail(staleRoom(documentName)),
                onSome: run,
              }),
            ),
            Effect.mapError(() => ({ reason: STORY_VIEW_STALE_REASON })),
            Effect.either,
            Runtime.runPromise(runtime),
          )
          .then(Either.getOrThrowWith(identity));

      const observed = (run: (hooks: CollabStoryHooks) => Effect.Effect<void>) =>
        Ref.get(installed).pipe(
          Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: run })),
          Runtime.runPromise(runtime),
        );

      const storyExtension: Extension<CollabHostContext> = {
        extensionName: STORY_EXTENSION_NAME,
        onAuthenticate: (payload) =>
          guarded(payload.documentName, (hooks) => hooks.authenticate(payload)),
        onLoadDocument: (payload) => guarded(payload.documentName, (hooks) => hooks.load(payload)),
        beforeHandleAwareness: (payload) => Promise.resolve(bindConnectionAwareness(payload)),
        connected: (payload) => observed((hooks) => hooks.connected(payload)),
        onChange: (payload) => observed((hooks) => hooks.change(payload)),
        onDisconnect: (payload) => observed((hooks) => hooks.disconnect(payload)),
        onStoreDocument: () => Promise.resolve(),
      };
      const instance = yield* Effect.acquireRelease(
        Effect.flatMap(redisExtension.make, (redis) =>
          Effect.sync(
            () =>
              new Hocuspocus<CollabHostContext>({
                name: replicaKey,
                quiet: true,
                yDocOptions: { gc: true, gcFilter: () => true },
                extensions: [redis, storyExtension],
              }),
          ),
        ),
        destroyHost,
      );

      return {
        instance,
        connect: Effect.fn("collab.host.connect")(
          ({ ws, request, context }: CollabConnectOptions) =>
            Effect.sync(() => instance.handleConnection(ws, request, context)),
        ),
        install: (hooks: CollabStoryHooks) =>
          Effect.acquireRelease(Ref.set(installed, Option.some(hooks)), () =>
            Ref.set(installed, Option.none()),
          ),
      };
    }),
    dependencies: [CollabRedisExtension.Default],
  },
) {}
