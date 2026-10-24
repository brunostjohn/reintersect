import type { ReplayDeferred, ReplayStructurer } from "#circleChat/replay/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";
import { replayStructuringLayer, runsRealStructuring } from "#circleChat/replay/scheduler";
import {
  CircleChatStructuringScheduler,
  scheduleCircleChatStructuring,
} from "#circleChat/scheduling";

interface Mode {
  readonly structurer: ReplayStructurer;
  readonly deferred: ReplayDeferred;
}

const scheduledUnder = (mode: Mode) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    yield* scheduleCircleChatStructuring({
      teamId: "team-1",
      unfiledMessageIds: ["message-1"],
      conversationIds: [],
    }).pipe(
      Effect.provide(replayStructuringLayer(mode)),
      Effect.provideService(CircleChatStructuringScheduler, {
        schedule: () => Ref.update(calls, (count) => count + 1),
        steerRun: () => Effect.void,
      }),
    );

    return yield* Ref.get(calls);
  });

describe("replayStructuringLayer", () => {
  it.effect("keeps the structuring jobs off for scripted, none and skipped replays", () =>
    Effect.gen(function* () {
      const modes: ReadonlyArray<Mode> = [
        { structurer: "scripted", deferred: "run" },
        { structurer: "none", deferred: "run" },
        { structurer: "scripted", deferred: "skip" },
        { structurer: "none", deferred: "skip" },
        { structurer: "real", deferred: "skip" },
      ];

      expect(yield* Effect.forEach(modes, scheduledUnder)).toEqual([0, 0, 0, 0, 0]);
      expect(modes.some(runsRealStructuring)).toBe(false);
    }),
  );

  it.effect("hands a real replay with deferred effects to the live scheduler", () =>
    Effect.gen(function* () {
      expect(yield* scheduledUnder({ structurer: "real", deferred: "run" })).toBe(1);
      expect(runsRealStructuring({ structurer: "real", deferred: "run" })).toBe(true);
    }),
  );
});
