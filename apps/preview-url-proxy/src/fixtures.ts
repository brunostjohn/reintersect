import type { AuthorizedPreview } from "#types";
import { FetchHttpClient, HttpLayerRouter } from "@effect/platform";
import { PREVIEW_REAUTHORIZE_MS } from "@reintersect/effect/previewUrls";
import { Clock, Context, Deferred, Effect, Layer } from "effect";
import { vi } from "vitest";
import { PreviewKeyring } from "#access";
import { PreviewControl } from "#control";
import { grantCookieName } from "#cookies";
import { grantKeys, sealGrant, sessionHash, viewerKey } from "#grant";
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
export const CONTROL_URL = "https://api.reintersect.com/internal/previews/authorize";

export const executionContext = () => ({
  waitUntil: vi.fn<(promise: Promise<unknown>) => void>(),
  passThroughOnException: vi.fn(),
  props: {},
  exports: {} as Cloudflare.Exports,
});

export const makeHandler = (transport: typeof fetch) =>
  HttpLayerRouter.toWebHandler(
    PreviewProxy.pipe(
      Layer.provideMerge(Layer.mergeAll(PreviewControl.Default, PreviewKeyring.Default)),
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

export const sessionCookie = (token: string) =>
  `__Secure-${CONFIG.PREVIEW_PROXY_AUTH_COOKIE_PREFIX}.session_token=${token}`;

interface GrantCookieOptions {
  readonly session: string;
  readonly expiresIn?: number;
  readonly host?: string;
}

export const grantCookie = ({
  session,
  expiresIn = PREVIEW_REAUTHORIZE_MS,
  host = new URL(PUBLIC_URL).hostname,
}: GrantCookieOptions) =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(CONFIG.PREVIEW_PROXY_SERVICE_SECRET);
    const now = yield* Clock.currentTimeMillis;
    const sth = yield* sessionHash(sessionCookie(session));

    const value = yield* sealGrant(keys, {
      v: 1,
      host,
      exp: now + expiresIn,
      sth,
      target: AUTHORIZATION.target,
      redirectOrigins: AUTHORIZATION.redirectOrigins,
    });

    return `${grantCookieName(CONFIG.PREVIEW_PROXY_AUTH_COOKIE_PREFIX)}=${value}`;
  }).pipe(Effect.runPromise);

export const viewerKeyFor = (session: string) =>
  Effect.gen(function* () {
    const keys = yield* grantKeys(CONFIG.PREVIEW_PROXY_SERVICE_SECRET);
    const sth = yield* sessionHash(sessionCookie(session));

    return yield* viewerKey({ keys, host: new URL(PUBLIC_URL).hostname, sth });
  }).pipe(Effect.runPromise);

export const pendingResponse = () => {
  const deferred = Effect.runSync(Deferred.make<Response>());

  return {
    response: Effect.runPromise(Deferred.await(deferred)),
    resolve: (response: Response) => Effect.runSync(Deferred.succeed(deferred, response)),
  };
};
