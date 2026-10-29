import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Cause, Context, Effect, Exit, Layer, Option, Schedule, TestServices } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { StoryAccess } from "#collab/auth/access";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { CollabAccessWatcher } from "#collab/auth/watcher";
import { CollabCoreLive } from "#collab/layer";
import {
  NoopStoryEditSinkLayer,
  seedCore,
  seedStory,
  testReplicaLayer,
} from "#collab/owner/lifecycleFixtures";
import { docOf, P1, P3 } from "#collab/owner/testFixtures";
import { StoryEditorRouter } from "#collab/ownership/editors";
import { ReadStoryRpc } from "#collab/ownership/ownerRpc";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { StoryOwnerRouter } from "#collab/ownership/router";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryOwnerWatch } from "#collab/ownership/watch";

const READ_ALL = { _tag: "ReadStory", request: { gates: null } } as const;

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const POLL = Schedule.spaced("50 millis");

const collab = Layer.build(CollabCoreLive.pipe(Layer.provide(NoopStoryEditSinkLayer)));

const seededStory = Effect.gen(function* () {
  const { storyId } = yield* seedStory({ title: "Launch", emoji: null });

  yield* seedCore({ storyId, core: docOf(P1, P3) });

  return storyId;
});

const blockIdsOf = (blocks: ReadonlyArray<{ readonly blockId: string }>) =>
  Array.map(blocks, ({ blockId }) => blockId);

layer(Layer.mergeAll(PostgresTestLayer, RedisTestLayer), { timeout: "180 seconds" })(
  "collab layer composition",
  (it) => {
    it.scoped("routes reads through the one registry the layer exposes", () =>
      Effect.gen(function* () {
        const context = yield* collab;
        const storyId = yield* seededStory;

        const read = yield* Context.get(context, StoryOwnerRouter).readStory(storyId, READ_ALL);
        const owned = yield* Context.get(context, StoryOwnerRegistry).owned(storyId);

        expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3"]);
        expect(Option.isSome(owned)).toBe(true);
      }).pipe(TestServices.provideLive),
    );

    it.scoped("answers other replicas and serves owner requests only once", () =>
      Effect.gen(function* () {
        const context = yield* collab;
        const remote = yield* Layer.build(
          ReplicaRpc.DefaultWithoutDependencies.pipe(
            Layer.provide(testReplicaLayer(`local:remote-${createId()}`)),
          ),
        ).pipe(Effect.map(Context.get(ReplicaRpc)));
        const { replicaKey } = Context.get(context, ReplicaIdentity);
        const storyId = yield* seededStory;

        yield* Context.get(context, StoryOwnerRouter).readStory(storyId, READ_ALL);

        const answered = yield* remote
          .call({
            definition: ReadStoryRpc,
            storyId,
            to: replicaKey,
            payload: { storyId, command: READ_ALL },
          })
          .pipe(Effect.retry({ schedule: POLL, times: 60 }));
        const servedAgain = yield* Effect.exit(Context.get(context, ReplicaRpc).serve([]));

        expect(blockIdsOf(answered.blocks)).toEqual(["p1", "p3"]);
        expect(Exit.isFailure(servedAgain) && Cause.isDie(servedAgain.cause)).toBe(true);
      }).pipe(TestServices.provideLive),
    );

    it.scoped("takes over a story nobody owns when another replica asks to read it", () =>
      Effect.gen(function* () {
        const context = yield* collab;
        const remote = yield* Layer.build(
          ReplicaRpc.DefaultWithoutDependencies.pipe(
            Layer.provide(testReplicaLayer(`local:remote-${createId()}`)),
          ),
        ).pipe(Effect.map(Context.get(ReplicaRpc)));
        const { replicaKey } = Context.get(context, ReplicaIdentity);
        const storyId = yield* seededStory;

        const answered = yield* remote
          .call({
            definition: ReadStoryRpc,
            storyId,
            to: replicaKey,
            payload: { storyId, command: READ_ALL },
          })
          .pipe(Effect.retry({ schedule: POLL, times: 60 }));
        const serving = yield* remote.servingReplicas;
        const owned = yield* Context.get(context, StoryOwnerRegistry).owned(storyId);

        expect(blockIdsOf(answered.blocks)).toEqual(["p1", "p3"]);
        expect(serving).toContain(replicaKey);
        expect(Option.isSome(owned)).toBe(true);
      }).pipe(TestServices.provideLive),
    );

    it.scoped("starts the editor, owner and access subscriptions", () =>
      Effect.gen(function* () {
        const context = yield* collab;

        yield* Effect.all([
          Context.get(context, StoryEditorRouter).subscribed,
          Context.get(context, StoryOwnerWatch).subscribed,
          Context.get(context, CollabAccessWatcher).subscribed,
        ]).pipe(Effect.timeout("10 seconds"));
      }).pipe(TestServices.provideLive),
    );

    it.scoped("lets the access watcher invalidate the cache the ticket path reads", () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const context = yield* collab;
        const access = Context.get(context, StoryAccess);
        const storyId = yield* seededStory;

        yield* Context.get(context, CollabAccessWatcher).subscribed;
        yield* access.signature({ session: BRUNO, storyId });
        yield* db.storyDoc.update({
          where: { storyId },
          data: { absorbedIntoStoryId: `story-${createId()}` },
        });

        const cached = yield* Effect.exit(access.signature({ session: BRUNO, storyId }));

        yield* publishStoryAccessChange({ _tag: "story", storyId });

        const revoked = yield* access
          .signature({ session: BRUNO, storyId })
          .pipe(Effect.flip, Effect.retry({ schedule: POLL, times: 60 }));

        expect(Exit.isSuccess(cached)).toBe(true);
        expect(revoked).toMatchObject({ _tag: "StoryNotFoundError", storyId });
      }).pipe(TestServices.provideLive),
    );
  },
);
