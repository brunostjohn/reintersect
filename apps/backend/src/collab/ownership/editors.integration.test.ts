import type { StoryEditorsMessage } from "#collab/ownership/events";
import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Context, Effect, Layer, Option, Ref, Schedule, TestServices } from "effect";
import { StoryEditorRouter } from "./editors";
import { publishStoryEditors } from "./events";
import { StoryOwnerRegistry } from "./registry";

const messageFor = (storyId: string): StoryEditorsMessage => ({
  storyId,
  room: `story/${storyId}/v/sigA@1`,
  memberId: "alice",
  blockIds: ["p1"],
  at: 1,
});

layer(RedisTestLayer, { timeout: "120 seconds" })("story editor routing", (it) => {
  it.scoped("hands attribution only to the stories this replica owns", () =>
    Effect.gen(function* () {
      const received = yield* Ref.make(Array.empty<StoryEditorsMessage>());
      const owned = createId();
      const elsewhere = createId();
      const story = {
        recordEditors: (message: StoryEditorsMessage) =>
          Ref.update(received, Array.append(message)),
      };
      const registry = Layer.succeed(StoryOwnerRegistry, {
        owned: (storyId: string) =>
          Effect.succeed(storyId === owned ? Option.some(story) : Option.none()),
      } as never);
      const router = yield* Layer.build(
        StoryEditorRouter.Default.pipe(Layer.provide(registry)),
      ).pipe(Effect.map(Context.get(StoryEditorRouter)));

      yield* router.subscribed;
      yield* publishStoryEditors(messageFor(elsewhere));
      yield* publishStoryEditors(messageFor(owned));
      yield* Ref.get(received).pipe(
        Effect.repeat({
          schedule: Schedule.spaced("20 millis"),
          until: (all) => all.length > 0,
        }),
        Effect.timeout("5 seconds"),
      );

      expect(yield* Ref.get(received)).toEqual([messageFor(owned)]);
    }).pipe(TestServices.provideLive),
  );
});
