import * as Sentry from "@sentry/effect/client";
import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "$lib/effect/api";
import { RPCClient } from "$lib/effect/rpc";
import { sentryOptions } from "$lib/sentry";
import { dev } from "$lib/utils";

const LiveLayer = Layer.mergeAll(
  APIClient.Default,
  RPCClient,
  dev ? Layer.empty : Sentry.effectLayer(sentryOptions),
);
export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
