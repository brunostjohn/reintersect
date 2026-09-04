import { Headers } from "@effect/platform";
import { RpcClient } from "@effect/rpc";
import * as Sentry from "@sentry/effect/client";
import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "@/lib/effect/api";
import { RPCClient } from "@/lib/effect/rpc";
import { sentryOptions } from "@/lib/sentry";

const LiveLayer = Layer.mergeAll(
  Layer.locallyScoped(
    RpcClient.currentHeaders,
    Headers.fromInput({ "x-reintersect-product": "mobile" }),
  ),
  APIClient.Default,
  RPCClient,
  // @ts-expect-error - monorepo type resolution skill issue, this works fine
  Sentry.effectLayer(sentryOptions),
);
const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
