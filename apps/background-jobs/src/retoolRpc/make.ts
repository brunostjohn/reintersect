import type { LayersProvidedByMainLive } from "@/layers";
import type { RetoolRPCFunctionSpec } from "@/retoolRpc/types";
import { Effect, Layer, type Schema } from "effect";
import { RetoolRPCService } from "@/retoolRpc/rpcService";

export const makeRpc = <
  S extends Schema.Annotable.Any,
  A,
  E,
  R extends LayersProvidedByMainLive,
  Run extends Effect.Effect<A, E, R>,
>({
  name,
  payload,
  run,
}: RetoolRPCFunctionSpec<S, A, E, R, Run>) => ({
  layer: Layer.effectDiscard(
    Effect.gen(function* () {
      const rpc = yield* RetoolRPCService;

      yield* rpc.register<S, A, E, R, Run>({ name, payload, run });
    }),
  ),
});
