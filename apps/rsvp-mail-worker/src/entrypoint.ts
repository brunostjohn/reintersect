import { FetchHttpClient } from "@effect/platform";
import { Effect, Layer } from "effect";
import { handleInboundEmail } from "#inbound";
import { WorkerEnv } from "#platform";

const NativeFetch = Layer.succeed(FetchHttpClient.Fetch, (input, init) =>
  globalThis.fetch(input, init),
);
const Transport = Layer.mergeAll(FetchHttpClient.layer, NativeFetch);

export const worker = {
  email: async (message, env) => {
    await handleInboundEmail(message).pipe(
      Effect.tapError((error) => Effect.logError("Calendar reply was not delivered", { error })),
      Effect.provide(Transport),
      Effect.provideService(WorkerEnv, env),
      Effect.runPromise,
    );
  },
} satisfies ExportedHandler<CloudflareBindings>;

// biome-ignore lint/style/noDefaultExport: Cloudflare requires a default module Worker entrypoint.
export default worker;
