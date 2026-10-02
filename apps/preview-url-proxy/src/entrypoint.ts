import { FetchHttpClient, HttpLayerRouter } from "@effect/platform";
import { Context, Layer } from "effect";
import { PreviewKeyring } from "#access";
import { PreviewControl } from "#control";
import { PreviewProxy } from "#index";
import { ExecutionCtx, WorkerEnv } from "#platform";

const NativeFetch = Layer.succeed(FetchHttpClient.Fetch, (input, init) =>
  globalThis.fetch(input, init),
);
const Transport = Layer.mergeAll(FetchHttpClient.layer, NativeFetch);
const Isolate = Layer.mergeAll(PreviewControl.Default, PreviewKeyring.Default);

const { handler } = HttpLayerRouter.toWebHandler(
  PreviewProxy.pipe(Layer.provideMerge(Isolate), Layer.provideMerge(Transport)),
  { disableLogger: true },
);

export const worker = {
  fetch: (request, env, context) =>
    handler(request, Context.make(WorkerEnv, env).pipe(Context.add(ExecutionCtx, context))),
} satisfies ExportedHandler<CloudflareBindings>;

// biome-ignore lint/style/noDefaultExport: Cloudflare requires a default module Worker entrypoint.
export default worker;
