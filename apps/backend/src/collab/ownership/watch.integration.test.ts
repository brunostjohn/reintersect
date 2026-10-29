import { expect, layer } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Context, Effect, Layer, Ref, TestClock } from "effect";
import { CollabConnections } from "#collab/host/connections";
import { StoryLease } from "#collab/ownership/lease";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { encodeStoryRoom } from "#collab/room";
import { STORY_OWNER_PRESENCE_CHECK_INTERVAL, StoryOwnerWatch } from "./watch";

const STORY_ID = "story-defecting-takeover";

const ROOM = encodeStoryRoom({ storyId: STORY_ID, sigHash: "sighash", epoch: 1 });

const ownerlessLease = StoryLease.make({
  acquire: () => Effect.succeedNone,
  renew: () => Effect.succeedNone,
  release: () => Effect.succeed(false),
  holder: () => Effect.succeedNone,
});

const defectingRegistry = (attempts: Ref.Ref<number>) =>
  StoryOwnerRegistry.make({
    acquire: () =>
      Ref.update(attempts, (count) => count + 1).pipe(
        Effect.zipRight(Effect.dieMessage("The takeover hit a defect")),
      ),
    owned: () => Effect.succeedNone,
    stepDown: () => Effect.void,
    release: () => Effect.void,
    absorbInto: () => Effect.dieMessage("No absorb in this test"),
    drain: Effect.void,
    draining: Effect.succeed(false),
  });

layer(RedisTestLayer, { timeout: "60 seconds" })("story owner watch", (it) => {
  it.scoped("keeps checking for missing owners after a takeover dies", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);

      const connections = Context.get(
        yield* Layer.build(CollabConnections.Default),
        CollabConnections,
      );

      yield* connections.add({
        connection: { document: { name: ROOM } } as never,
        memberId: "member1",
        gates: [],
      });
      yield* Layer.build(
        StoryOwnerWatch.Default.pipe(
          Layer.provide(
            Layer.mergeAll(
              Layer.succeed(CollabConnections, connections),
              Layer.succeed(StoryOwnerRegistry, defectingRegistry(attempts)),
              Layer.succeed(StoryLease, ownerlessLease),
            ),
          ),
        ),
      );
      yield* TestClock.adjust(STORY_OWNER_PRESENCE_CHECK_INTERVAL);
      yield* TestClock.adjust(STORY_OWNER_PRESENCE_CHECK_INTERVAL);

      expect(yield* Ref.get(attempts)).toBe(3);
    }),
  );
});
