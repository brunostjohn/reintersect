import type { StoryEditorsMessage } from "#collab/ownership/events";
import { Deferred, Effect, Option, Schedule, Stream } from "effect";
import { storyEditorMessages } from "#collab/ownership/events";
import { StoryOwnerRegistry } from "#collab/ownership/registry";

const EDITORS_RESUBSCRIBE = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.jittered,
);

export class StoryEditorRouter extends Effect.Service<StoryEditorRouter>()(
  "@reintersect/backend/collab/StoryEditorRouter",
  {
    scoped: Effect.gen(function* () {
      const registry = yield* StoryOwnerRegistry;

      const subscribed = yield* Deferred.make<void>();

      const route = (message: StoryEditorsMessage) =>
        registry.owned(message.storyId).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (story) => story.recordEditors(message),
            }),
          ),
        );

      yield* storyEditorMessages.pipe(
        Effect.tap(() => Deferred.succeed(subscribed, undefined)),
        Effect.flatMap(Stream.runForEach(route)),
        Effect.scoped,
        Effect.tapError((error) =>
          Effect.logWarning("The story editors subscription dropped", {
            cause: error.cause._tag,
          }),
        ),
        Effect.retry(EDITORS_RESUBSCRIBE),
        Effect.repeat(EDITORS_RESUBSCRIBE),
        Effect.forkScoped,
      );

      return { subscribed: Deferred.await(subscribed) };
    }),
  },
) {}
