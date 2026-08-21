import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "$lib/effect/api";
import { RPCClient } from "$lib/effect/rpc";
import { ToolMetadataLoader } from "$lib/effect/toolMetadataLoader";
import { BrowserTracerLayer } from "$lib/effect/tracer";

const LiveLayer = Layer.mergeAll(
  APIClient.Default,
  RPCClient,
  ToolMetadataLoader.Default,
  BrowserTracerLayer,
);
export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
