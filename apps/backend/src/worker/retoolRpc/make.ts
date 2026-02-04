import { RetoolRPCFunctionSpec } from "./types";
import { Effect, Layer, Schema } from "effect";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { RetoolRPCService } from "./rpcService";

export const makeRpc = <
  S extends Schema.Annotable.Any,
  A,
  E,
  R extends LayersProvidedByMainLiveUnmemoized,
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
