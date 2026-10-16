import type { GatewayBindings } from "#types";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { BackendCallbacks } from "#callbacks";
import { EgressCredentials, egressResponse } from "#egress";
import { BackendEnv, NativeTransport } from "#platform";
import { errorResponse } from "#responses";
import { deliverTail } from "#tail";
import { EgressParams } from "#target";

const runtime = ManagedRuntime.make(
  EgressCredentials.Default.pipe(
    Layer.provideMerge(BackendCallbacks.Default),
    Layer.provideMerge(NativeTransport),
  ),
);

const outboundEgress = (request: Request, env: GatewayBindings) =>
  Schema.decodeUnknown(EgressParams)(env).pipe(
    Effect.flatMap((params) => egressResponse(request, params)),
    Effect.catchTag("ParseError", () =>
      Effect.logError("Outbound parameters are missing").pipe(
        Effect.as(errorResponse(502, "egress_params_invalid")),
      ),
    ),
  );

export const gateway = {
  fetch: (request, env) =>
    outboundEgress(request, env).pipe(Effect.provideService(BackendEnv, env), runtime.runPromise),
  tail: (events, env) =>
    deliverTail(events, Option.none()).pipe(
      Effect.provideService(BackendEnv, env),
      runtime.runPromise,
    ),
} satisfies ExportedHandler<GatewayBindings>;

// biome-ignore lint/style/noDefaultExport: Cloudflare requires a default module Worker entrypoint.
export default gateway;
