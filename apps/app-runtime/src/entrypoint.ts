import type { EgressParams } from "#target";
import type { AppTailProps } from "#types";
import { WorkerEntrypoint } from "cloudflare:workers";
import { Effect, Layer, ManagedRuntime, Option } from "effect";
import { BackendCallbacks } from "#callbacks";
import { EgressCredentials, egressResponse } from "#egress";
import { InboundTargets } from "#inbound";
import { PreviewLoads } from "#loader";
import { BackendEnv, ExecutionCtx, NativeTransport, RuntimeEnv } from "#platform";
import { handleRequest } from "#routes";
import { deliverTail } from "#tail";

const runtime = ManagedRuntime.make(
  Layer.mergeAll(EgressCredentials.Default, InboundTargets.Default, PreviewLoads.Default).pipe(
    Layer.provideMerge(BackendCallbacks.Default),
    Layer.provideMerge(NativeTransport),
  ),
);

export class Egress extends WorkerEntrypoint<CloudflareBindings, EgressParams> {
  fetch(request: Request) {
    return egressResponse(request, this.ctx.props).pipe(
      Effect.provideService(BackendEnv, this.env),
      runtime.runPromise,
    );
  }
}

export class AppTail extends WorkerEntrypoint<CloudflareBindings, AppTailProps> {
  tail(events: TraceItem[]) {
    return deliverTail(events, Option.some(this.ctx.props)).pipe(
      Effect.provideService(BackendEnv, this.env),
      runtime.runPromise,
    );
  }
}

export const worker = {
  fetch: (request, env, context) =>
    handleRequest(request).pipe(
      Effect.provideService(RuntimeEnv, env),
      Effect.provideService(BackendEnv, env),
      Effect.provideService(ExecutionCtx, context),
      runtime.runPromise,
    ),
} satisfies ExportedHandler<CloudflareBindings>;

// biome-ignore lint/style/noDefaultExport: Cloudflare requires a default module Worker entrypoint.
export default worker;
