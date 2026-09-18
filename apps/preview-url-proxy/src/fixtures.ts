import type { AuthorizedPreview } from "#types";
import { FetchHttpClient, HttpLayerRouter } from "@effect/platform";
import { Context, Layer } from "effect";
import { vi } from "vitest";
import { PreviewProxy } from "#index";
import { ExecutionCtx, WorkerEnv } from "#platform";

export const CONFIG: CloudflareBindings = {
  PREVIEW_PROXY_AUTH_COOKIE_PREFIX: "reintersect",
  PREVIEW_PROXY_ROOT: "previews.reintersect.com",
  PREVIEW_PROXY_BACKEND_URL: "https://api.reintersect.com",
  PREVIEW_PROXY_DASHBOARD_URL: "https://app.reintersect.com",
  PREVIEW_PROXY_SERVICE_SECRET: "control-secret",
  PREVIEW_PROXY_PUBLIC_PORT: "",
};

export const AUTHORIZATION: AuthorizedPreview = {
  status: "authorized",
  target: {
    origin: "https://sandbox-one.vercel.run",
    port: 3000,
    protocol: "http",
    secret: "gateway-secret",
  },
  allowedOrigin: null,
  redirectOrigins: [],
};

export const PUBLIC_URL = "https://3000-work-example-abcdef.previews.reintersect.com";

export const executionContext = () => ({
  waitUntil: vi.fn<(promise: Promise<unknown>) => void>(),
  passThroughOnException: vi.fn(),
  props: {},
  exports: {} as Cloudflare.Exports,
});

export const makeHandler = (transport: typeof fetch) =>
  HttpLayerRouter.toWebHandler(
    PreviewProxy.pipe(
      Layer.provideMerge(
        Layer.mergeAll(FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, transport)),
      ),
    ),
    { disableLogger: true },
  );

export const call = (
  handler: ReturnType<typeof makeHandler>,
  request: Request,
  context: ExecutionContext = executionContext(),
) =>
  handler.handler(
    request,
    Context.make(WorkerEnv, CONFIG).pipe(Context.add(ExecutionCtx, context)),
  );
