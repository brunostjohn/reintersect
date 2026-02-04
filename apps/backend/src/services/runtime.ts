import { ReintersectRuntime } from "@/effects";
import { Effect } from "effect";

export class RuntimeService extends Effect.Service<RuntimeService>()(
  "@reintersect/backend/runtime/RuntimeService",
  {
    effect: Effect.gen(function* () {
      return yield* Effect.succeed(ReintersectRuntime);
    }),
  },
) {}
