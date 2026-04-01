import { Effect, Layer, ManagedRuntime } from "effect";
import { MainLive } from "@/layers";

export const ReintersectRuntime = ManagedRuntime.make(MainLive.pipe(Layer.provide(Layer.scope)));

export class RuntimeService extends Effect.Service<RuntimeService>()(
  "@reintersect/backend/runtime/RuntimeService",
  {
    effect: Effect.gen(function* () {
      return yield* Effect.succeed(ReintersectRuntime);
    }),
  },
) {}
