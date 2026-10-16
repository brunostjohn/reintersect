import { PosthogTest } from "@reintersect/effect/test";
import { Duration, Effect, Schedule, TestServices } from "effect";

export const capturedEvent = (name: string) =>
  Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.flatten,
    Effect.map((events) => events.filter(({ event }) => event === name)),
  );

export const capturedEventsSettled = (name: string) =>
  TestServices.provideLive(
    capturedEvent(name).pipe(
      Effect.filterOrFail((events) => events.length > 0),
      Effect.retry({ schedule: Schedule.spaced(Duration.millis(20)), times: 250 }),
    ),
  );
