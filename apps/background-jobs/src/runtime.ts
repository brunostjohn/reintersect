import { Effect, Layer, ManagedRuntime } from "effect";
import { MainLive } from "#layers";

const ReintersectRuntime = ManagedRuntime.make(MainLive.pipe(Layer.provide(Layer.scope)));

export class RuntimeService extends Effect.Service<RuntimeService>()(
  "@reintersect/backend/runtime/RuntimeService",
  {
    effect: Effect.succeed(ReintersectRuntime),
  },
) {}
