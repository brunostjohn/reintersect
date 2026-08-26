import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, FiberId, Logger } from "effect";
import { logRealtimeActivityHandlerFailure } from "./handlerFailure";

const captureLogs = (logs: unknown[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ message }) => {
      logs.push(message);
    }),
  );

describe("logRealtimeActivityHandlerFailure", () => {
  it.effect("does not log expected RPC interruption", () =>
    Effect.gen(function* () {
      const logs: unknown[] = [];

      yield* logRealtimeActivityHandlerFailure(
        "Failed to handle realtime activity",
        Cause.interrupt(FiberId.make(1, 0)),
      ).pipe(Effect.provide(captureLogs(logs)));

      expect(logs).toHaveLength(0);
    }),
  );

  it.effect("logs non-interruption failures", () =>
    Effect.gen(function* () {
      const logs: unknown[] = [];

      yield* logRealtimeActivityHandlerFailure(
        "Failed to handle realtime activity",
        Cause.fail("boom"),
      ).pipe(Effect.provide(captureLogs(logs)));

      expect(logs).toEqual([
        [
          "Failed to handle realtime activity",
          expect.objectContaining({ cause: Cause.fail("boom") }),
        ],
      ]);
    }),
  );
});
