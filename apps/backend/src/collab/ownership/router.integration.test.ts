import type { StoryOpResult } from "@reintersect/story-doc";
import type { OwnedStory } from "#collab/owner/types";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import {
  Array,
  Context,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  TestClock,
  TestServices,
} from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import {
  makeMemoryRoomHost,
  NoopStoryEditSinkLayer,
  seedCore,
  seedStory,
  TestStorySchemaLayer,
  testReplicaLayer,
  writeRequest,
} from "#collab/owner/lifecycleFixtures";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { docOf, insertAfter, P1, P3 } from "#collab/owner/testFixtures";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryOwnerUnavailableError } from "#collab/types";
import { STORY_ROUTE_ATTEMPTS, StoryOwnerRouter, storyOwnerRpcHandlers } from "./router";

const TestLayer = Layer.mergeAll(
  PostgresTestLayer,
  RedisTestLayer,
  TestStorySchemaLayer,
  NoopStoryEditSinkLayer,
);

const CORE = docOf(P1, P3);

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
    replicaKey,
    router: Context.get(context, StoryOwnerRouter),
    registry: Context.get(context, StoryOwnerRegistry),
    lease: Context.get(context, StoryLease),
  };
});

const seededStory = Effect.gen(function* () {
  const seeded = yield* seedStory({ title: "Launch", emoji: null });

  yield* seedCore({ storyId: seeded.storyId, core: CORE });

  return seeded.storyId;
});

const blockIdsOf = (blocks: ReadonlyArray<{ readonly blockId: string }>) =>
  Array.map(blocks, ({ blockId }) => blockId);

const outcomeOf = (result: StoryOpResult) =>
  result._tag === "applied"
    ? { _tag: result._tag, opIndex: result.opIndex, blockIds: result.blockIds }
    : result;

const GHOST = "local:ghost";

const unansweredRouter = Effect.gen(function* () {
  const calls = yield* Ref.make(0);

  const context = yield* Layer.build(
    StoryOwnerRouter.DefaultWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(
            StoryOwnerRegistry,
            StoryOwnerRegistry.make({
              acquire: () => Effect.dieMessage("The ghost owner holds the lease"),
              owned: () => Effect.succeedNone,
              stepDown: () => Effect.void,
              release: () => Effect.void,
              absorbInto: () => Effect.dieMessage("The ghost owner holds the lease"),
              drain: Effect.void,
              draining: Effect.succeed(false),
            }),
          ),
          Layer.succeed(
            StoryLease,
            StoryLease.make({
              acquire: () => Effect.succeedNone,
              renew: () => Effect.succeedNone,
              release: () => Effect.succeed(false),
              holder: () => Effect.succeedSome(GHOST),
            }),
          ),
          Layer.succeed(
            ReplicaRpc,
            ReplicaRpc.make({
              call: () =>
                Ref.update(calls, (count) => count + 1).pipe(
                  Effect.zipRight(
                    Effect.fail(
                      new StoryOwnerUnavailableError({
                        storyId: "story-ghost",
                        reason: "unreachable",
                      }),
                    ),
                  ),
                ),
              serve: () => Effect.void,
              servingReplicas: Effect.succeed([GHOST]),
            }),
          ),
          testReplicaLayer("local:asker"),
        ),
      ),
    ),
  );

  return { router: Context.get(context, StoryOwnerRouter), calls };
});

const STALLED = "local:stalled";

const STALLED_STORY = "story-stalled";

const stalledStory: OwnedStory = {
  storyId: STALLED_STORY,
  token: 1,
  exit: Effect.never,
  ensureView: () => Effect.never,
  loadView: () => Effect.never,
  attachRoom: () => Effect.never,
  submitWrite: () => Effect.never,
  read: () => Effect.never,
  attribute: () => Effect.void,
  recordEditors: () => Effect.void,
  seal: Effect.void,
};

const stalledLocalRouter = Effect.gen(function* () {
  const context = yield* Layer.build(
    StoryOwnerRouter.DefaultWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(
            StoryOwnerRegistry,
            StoryOwnerRegistry.make({
              acquire: () => Effect.succeed(stalledStory),
              owned: () => Effect.succeedSome(stalledStory),
              stepDown: () => Effect.void,
              release: () => Effect.void,
              absorbInto: () => Effect.dieMessage("No absorb in this test"),
              drain: Effect.void,
              draining: Effect.succeed(false),
            }),
          ),
          Layer.succeed(
            StoryLease,
            StoryLease.make({
              acquire: () => Effect.succeedNone,
              renew: () => Effect.succeedNone,
              release: () => Effect.succeed(false),
              holder: () => Effect.succeedSome(STALLED),
            }),
          ),
          Layer.succeed(
            ReplicaRpc,
            ReplicaRpc.make({
              call: () => Effect.dieMessage("A local write never goes remote"),
              serve: () => Effect.void,
              servingReplicas: Effect.succeed([STALLED]),
            }),
          ),
          testReplicaLayer(STALLED),
        ),
      ),
    ),
  );

  return Context.get(context, StoryOwnerRouter);
});

layer(TestLayer, { timeout: "180 seconds" })("story owner router", (it) => {
  it.scoped("handles a command locally when this replica owns the story", () =>
    Effect.gen(function* () {
      const owner = yield* replica;
      const storyId = yield* seededStory;

      yield* owner.registry.acquire(storyId);

      const read = yield* owner.router.readStory(storyId, READ_ALL);

      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3"]);
      expect(yield* owner.lease.holder(storyId)).toEqual(Option.some(owner.replicaKey));
    }).pipe(TestServices.provideLive),
  );

  it.scoped("takes ownership when the story's lease is free", () =>
    Effect.gen(function* () {
      const asker = yield* replica;
      const storyId = yield* seededStory;

      const read = yield* asker.router.readStory(storyId, READ_ALL);

      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p3"]);
      expect(yield* asker.lease.holder(storyId)).toEqual(Option.some(asker.replicaKey));
      expect(Option.isSome(yield* asker.registry.owned(storyId))).toBe(true);
    }).pipe(TestServices.provideLive),
  );

  it.scoped("forwards commands to the replica that owns the story", () =>
    Effect.gen(function* () {
      const owner = yield* replica;
      const asker = yield* replica;
      const storyId = yield* seededStory;

      yield* owner.registry.acquire(storyId);

      const written = yield* asker.router.submitWrite(storyId, {
        _tag: "SubmitWrite",
        request: writeRequest({
          writeId: "w-forwarded",
          op: insertAfter({ after: "p1", block: paragraph("p2", text("Forwarded")), gate: null }),
          durability: "applied",
        }),
      });
      const read = yield* asker.router.readStory(storyId, READ_ALL);

      expect(Array.map(written.results, ({ _tag }) => _tag)).toEqual(["applied"]);
      expect(blockIdsOf(read.blocks)).toEqual(["p1", "p2", "p3"]);
      expect(yield* asker.registry.owned(storyId)).toEqual(Option.none());
      expect(yield* asker.lease.holder(storyId)).toEqual(Option.some(owner.replicaKey));
    }).pipe(TestServices.provideLive),
  );

  it.scoped(
    "answers a write retried on a new owner with its first result and applies it once",
    () =>
      Effect.gen(function* () {
        const first = yield* replica;
        const second = yield* replica;
        const storyId = yield* seededStory;
        const command = {
          _tag: "SubmitWrite",
          request: writeRequest({
            writeId: "w-retried-elsewhere",
            op: insertAfter({ after: "p1", block: paragraph("p2", text("Once")), gate: null }),
            durability: "persisted",
          }),
        } as const;

        yield* first.registry.acquire(storyId);

        const unanswered = yield* first.router.submitWrite(storyId, command);

        yield* first.registry.release(storyId);

        const retried = yield* second.router.submitWrite(storyId, command);
        const read = yield* second.router.readStory(storyId, READ_ALL);

        expect(Array.map(unanswered.results, ({ _tag }) => _tag)).toEqual(["applied"]);
        expect(Array.map(retried.results, outcomeOf)).toEqual(
          Array.map(unanswered.results, outcomeOf),
        );
        expect(retried.coreSeq).toBe(unanswered.coreSeq);
        expect(blockIdsOf(read.blocks)).toEqual(["p1", "p2", "p3"]);
        expect(yield* second.lease.holder(storyId)).toEqual(Option.some(second.replicaKey));
      }).pipe(TestServices.provideLive),
  );

  it.scoped("gives up as unavailable after three unanswered attempts", () =>
    Effect.gen(function* () {
      const { router, calls } = yield* unansweredRouter;

      const fiber = yield* Effect.fork(Effect.flip(router.readStory("story-ghost", READ_ALL)));

      yield* TestClock.adjust(Duration.seconds(60));

      expect(yield* Fiber.join(fiber)).toEqual(
        new StoryOwnerUnavailableError({ storyId: "story-ghost", reason: "unreachable" }),
      );
      expect(yield* Ref.get(calls)).toBe(STORY_ROUTE_ATTEMPTS);
    }),
  );

  it.scoped("gives up on a local write that never settles as a timeout", () =>
    Effect.gen(function* () {
      const router = yield* stalledLocalRouter;

      const fiber = yield* Effect.fork(
        Effect.flip(
          router.submitWrite(STALLED_STORY, {
            _tag: "SubmitWrite",
            request: writeRequest({
              writeId: "w-stalled",
              op: insertAfter({ after: "p1", block: paragraph("p2", text("Stalled")), gate: null }),
              durability: "persisted",
            }),
          }),
        ),
      );

      yield* TestClock.adjust(Duration.seconds(60));

      expect(yield* Fiber.join(fiber)).toEqual(
        new StoryOwnerUnavailableError({ storyId: STALLED_STORY, reason: "timeout" }),
      );
    }),
  );
});
