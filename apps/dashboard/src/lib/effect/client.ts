import { Headers } from "@effect/platform";
import { RpcClient } from "@effect/rpc";
import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { AgentAttachmentClient } from "$lib/effect/agentAttachments";
import { APIClient } from "$lib/effect/api";
import { RPCClient } from "$lib/effect/rpc";
import { ToolMetadataLoader } from "$lib/effect/toolMetadataLoader";
import { BrowserTracerLayer } from "$lib/effect/tracer";
import { productHeaders } from "$lib/product";

const LiveLayer = Layer.mergeAll(
  Layer.locallyScoped(RpcClient.currentHeaders, Headers.fromInput(productHeaders())),
  APIClient.Default,
  AgentAttachmentClient.Default,
  RPCClient,
  ToolMetadataLoader.Default,
  BrowserTracerLayer,
);
export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
