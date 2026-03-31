// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { Cause, Channel, Effect, Layer, Logger, ManagedRuntime, Sink, Stream } from "effect";
// biome-ignore lint/correctness/noUnusedImports: used by ts to not freak the fuck out
import { NodeInspectSymbol } from "effect/Inspectable";
import { ReintersectRuntime } from "@/effects";

export class RuntimeService extends Effect.Service<RuntimeService>()(
  "@reintersect/backend/runtime/RuntimeService",
  {
    effect: Effect.gen(function* () {
      return yield* Effect.succeed(ReintersectRuntime);
    }),
  },
) {}
