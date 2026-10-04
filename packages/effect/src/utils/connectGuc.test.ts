import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Ref } from "effect";
import {
  CONNECT_APPLY_GUC,
  CONNECT_CAPTURE_GUC,
  markConnectApply,
  markConnectCaptureOff,
  SET_CONNECT_APPLY_SQL,
  SET_CONNECT_CAPTURE_OFF_SQL,
} from "./connectGuc";

const recordingPrisma = (queries: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.succeed(PrismaService, {
    $executeRawUnsafe: (query: string) =>
      Ref.update(queries, (recorded) => [...recorded, query]).pipe(Effect.as(1)),
  } as unknown as PrismaService);

describe("connect GUCs", () => {
  it("sets transaction-local settings", () => {
    expect(CONNECT_APPLY_GUC).toBe("reintersect.connect_apply");
    expect(CONNECT_CAPTURE_GUC).toBe("reintersect.connect_capture");
    expect(SET_CONNECT_APPLY_SQL).toBe(
      "SELECT set_config('reintersect.connect_apply', 'on', true)",
    );
    expect(SET_CONNECT_CAPTURE_OFF_SQL).toBe(
      "SELECT set_config('reintersect.connect_capture', 'off', true)",
    );
  });

  it.effect("markConnectApply runs the apply statement through the Prisma client", () =>
    Effect.gen(function* () {
      const queries = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* markConnectApply.pipe(Effect.provide(recordingPrisma(queries)));

      expect(yield* Ref.get(queries)).toEqual([SET_CONNECT_APPLY_SQL]);
    }),
  );

  it.effect("markConnectCaptureOff runs the capture opt-out statement", () =>
    Effect.gen(function* () {
      const queries = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* markConnectCaptureOff.pipe(Effect.provide(recordingPrisma(queries)));

      expect(yield* Ref.get(queries)).toEqual([SET_CONNECT_CAPTURE_OFF_SQL]);
    }),
  );
});
