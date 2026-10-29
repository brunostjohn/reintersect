import type { Extension, Hocuspocus } from "@hocuspocus/server";
import { describe, expect, it } from "@effect/vitest";
import { Document } from "@hocuspocus/server";
import { Effect, Exit, Layer, Scope } from "effect";
import { STORY_VIEW_STALE_REASON } from "#collab/clientContract";
import {
  CollabHost,
  type CollabHostContext,
  CollabRedisExtension,
  type CollabStoryHooks,
  staleRoom,
} from "#collab/host/hocuspocus";
import { ReplicaIdentity } from "#collab/ownership/replica";

const REPLICA_KEY = "replica-test:host";
const ROOM = "story/story1/v/sighash@1";
const ACTOR = { memberId: "member1", organizationId: "org1", userId: "user1" };

const hostLayer = (extension: Extension) =>
  CollabHost.DefaultWithoutDependencies.pipe(
    Layer.provide([
      Layer.succeed(
        CollabRedisExtension,
        CollabRedisExtension.make({ make: Effect.succeed(extension) }),
      ),
      Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey: REPLICA_KEY })),
    ]),
  );

const settle = (run: () => Promise<unknown>) =>
  Effect.promise(() =>
    run().then(
      (value) => ({ accepted: value }),
      (error: unknown) => ({ refused: error }),
    ),
  );

const authenticate = (instance: Hocuspocus<CollabHostContext>) =>
  settle(() =>
    instance.hooks("onAuthenticate", {
      context: { actor: ACTOR },
      documentName: ROOM,
      instance,
      requestHeaders: new Headers(),
      requestParameters: new URLSearchParams(),
      request: new Request("http://localhost/collab"),
      socketId: "socket1",
      token: "token",
      connectionConfig: { readOnly: false, isAuthenticated: false },
      providerVersion: null,
    }),
  );

const load = (instance: Hocuspocus<CollabHostContext>) =>
  settle(() =>
    instance.hooks("onLoadDocument", {
      context: { actor: ACTOR },
      document: new Document(ROOM),
      documentName: ROOM,
      instance,
      requestHeaders: new Headers(),
      requestParameters: new URLSearchParams(),
      socketId: "socket1",
      connectionConfig: { readOnly: false, isAuthenticated: true },
    }),
  );

const REFUSED = { refused: { reason: STORY_VIEW_STALE_REASON } };

const acceptingHooks: CollabStoryHooks = {
  authenticate: ({ documentName }) =>
    Effect.succeed({
      storyId: "story1",
      memberId: ACTOR.memberId,
      organizationId: ACTOR.organizationId,
      sigHash: "sighash",
      gates: [],
      room: documentName,
      presence: { name: "Ada", avatarUrl: null },
    }),
  load: ({ documentName }) => Effect.fail(staleRoom(documentName)),
  connected: () => Effect.void,
  change: () => Effect.void,
  disconnect: () => Effect.void,
};

describe("CollabHost", () => {
  it.scoped("builds one quiet, garbage-collecting Hocuspocus named after the replica", () =>
    Effect.gen(function* () {
      const host = yield* CollabHost;

      expect(host.instance.configuration).toMatchObject({
        name: REPLICA_KEY,
        quiet: true,
        yDocOptions: { gc: true },
      });
    }).pipe(Effect.provide(hostLayer({}))),
  );

  it.scoped(
    "refuses authentication and loading with the stale reason until hooks are installed",
    () =>
      Effect.gen(function* () {
        const host = yield* CollabHost;

        expect(yield* authenticate(host.instance)).toEqual(REFUSED);
        expect(yield* load(host.instance)).toEqual(REFUSED);
        expect(staleRoom(ROOM)).toMatchObject({ storyId: "story1", room: ROOM });
        expect(staleRoom("story-core/story1")).toMatchObject({ storyId: "" });
      }).pipe(Effect.provide(hostLayer({}))),
  );

  it.scoped(
    "runs the installed hooks, maps their failures to the stale reason, and uninstalls",
    () =>
      Effect.gen(function* () {
        const host = yield* CollabHost;

        const scope = yield* Scope.make();

        yield* host.install(acceptingHooks).pipe(Scope.extend(scope));

        expect(yield* authenticate(host.instance)).toMatchObject({
          accepted: { storyId: "story1", sigHash: "sighash", room: ROOM },
        });
        expect(yield* load(host.instance)).toEqual(REFUSED);

        yield* Scope.close(scope, Exit.void);

        expect(yield* authenticate(host.instance)).toEqual(REFUSED);
      }).pipe(Effect.provide(hostLayer({}))),
  );

  it.effect("runs the extensions' onDestroy when its scope closes", () =>
    Effect.gen(function* () {
      const destroyed: Array<string> = [];
      const extension: Extension = {
        onDestroy: () => Promise.resolve(destroyed.push("destroyed")),
      };

      yield* Effect.scoped(Layer.build(hostLayer(extension)));

      expect(destroyed).toEqual(["destroyed"]);
    }),
  );
});
