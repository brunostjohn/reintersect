import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "$lib/effect/api";
import { RPCClient } from "$lib/effect/rpc";

const LiveLayer = Layer.mergeAll(APIClient.Default, RPCClient);
export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
