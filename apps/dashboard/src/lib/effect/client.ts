import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";

import { APIClient } from "./api";
import { RPCClient } from "./rpc";

const LiveLayer = Layer.mergeAll(APIClient.Default, RPCClient);
const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
