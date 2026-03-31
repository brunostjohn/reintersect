import type { EventMessage } from "posthog-node";
import { Context, Effect, Layer } from "effect";
import { PosthogService } from "@/services";

export class PosthogTest extends Context.Tag("@reintersect/effect/testFixtures/posthog")<
  PosthogTest,
  {
    getCapturedEvents: Effect.Effect<EventMessage[]>;
  }
>() {}

const PosthogTestLive = Layer.effect(
  PosthogTest,
  Effect.sync(() => {
    const capturedEvents = [] as EventMessage[];

    return {
      getCapturedEvents: Effect.succeed(capturedEvents),
    };
  }),
);

const PosthogTestService = Layer.effect(
  PosthogService,
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    return {
      _tag: "@reintersect/backend/posthog/PosthogService" as const,
      capture: Effect.fn("posthog.capture.test")(function* (props: EventMessage) {
        const events = yield* posthog.getCapturedEvents;
        events.push(props);
      }),
    };
  }),
);

export const PosthogTestLayer = Layer.mergeAll(
  PosthogTestLive,
  PosthogTestService.pipe(Layer.provide(PosthogTestLive)),
);
