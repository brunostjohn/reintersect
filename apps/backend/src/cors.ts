import {
  HttpLayerRouter,
  HttpMiddleware,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { CurrentProduct, normalizeProduct, PRODUCT_HEADER } from "@reintersect/effect/product";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { isPlatformPreviewOrigin } from "#previews/platformOrigin";

const CORS_MAX_AGE_SECONDS = 7200;
const devAllowedOrigin = (origin: string) => {
  if (process.env.STACK_DASHBOARD_URL) {
    return origin === process.env.STACK_DASHBOARD_URL;
  }

  try {
    const url = new URL(origin);
    if (url.protocol !== "http:") return false;
    if (url.hostname === "localhost") return ["5173", "5177", "4000"].includes(url.port);

    return /^(10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|192\.168\.\d+\.\d+)$/.test(
      url.hostname,
    );
  } catch {
    return false;
  }
};

const productionAllowedOrigin = (origin: string) =>
  !isPlatformPreviewOrigin(origin) && /(.*\.reintersect\.com$)|(app:\/\/.*)/.test(origin);

export const allowedOrigin = (origin: string) =>
  dev ? devAllowedOrigin(origin) : productionAllowedOrigin(origin);

const internalCors = HttpMiddleware.cors({
  allowedOrigins: allowedOrigin,
  allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "SUBSCRIBE", "CALL"],
  credentials: true,
  maxAge: CORS_MAX_AGE_SECONDS,
});

const publicCors = HttpMiddleware.cors({
  allowedOrigins: ["*"],
  allowedMethods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: [PRODUCT_HEADER, "authorization", "content-type"],
  credentials: false,
  maxAge: CORS_MAX_AGE_SECONDS,
});

const recapCors = HttpMiddleware.cors({
  allowedOrigins: ["*"],
  allowedMethods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["content-type", "last-event-id"],
  credentials: false,
  maxAge: CORS_MAX_AGE_SECONDS,
});

const mcpCors = HttpMiddleware.cors({
  allowedOrigins: ["*"],
  allowedMethods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: [
    PRODUCT_HEADER,
    "authorization",
    "content-type",
    "mcp-protocol-version",
    "mcp-session-id",
    "mcp-method",
    "last-event-id",
    "x-anthropic-client",
  ],
  exposedHeaders: ["WWW-Authenticate", "mcp-session-id"],
  credentials: false,
  maxAge: CORS_MAX_AGE_SECONDS,
});

const mcpAuthCors = HttpMiddleware.cors({
  allowedOrigins: ["*"],
  allowedMethods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: [PRODUCT_HEADER, "authorization", "content-type", "mcp-session-id"],
  credentials: false,
  maxAge: CORS_MAX_AGE_SECONDS,
});

export const isPublicApiPath = (url: string) => /^\/v0(?:\/|\?|$)/u.test(url);

export const isPublicRecapPath = (url: string) => /^\/(?:call-recap|public-links)\//u.test(url);

export const isMcpPath = (url: string) =>
  /^\/mcp(?:\/|\?|$)/u.test(url) ||
  /^\/\.well-known\/oauth-(?:protected-resource|authorization-server)(?:\/|\?|$)/u.test(url);

export const isMcpAuthPath = (url: string) =>
  /^\/auth\/mcp\/(?:register|token|jwks|userinfo)(?:\/|\?|$)/u.test(url);

const corsForUrl = (url: string) => {
  if (isMcpPath(url)) return mcpCors;
  if (isMcpAuthPath(url)) return mcpAuthCors;
  if (isPublicRecapPath(url)) return recapCors;

  return isPublicApiPath(url) ? publicCors : internalCors;
};

export const CorsMiddleware = HttpLayerRouter.middleware(
  (httpEffect) =>
    HttpServerRequest.HttpServerRequest.pipe(
      Effect.flatMap((request) => {
        const publicPath =
          isPublicApiPath(request.url) ||
          isPublicRecapPath(request.url) ||
          isMcpPath(request.url) ||
          isMcpAuthPath(request.url);

        const { origin } = request.headers;
        const isAllowedSandboxDashboard = dev && devAllowedOrigin(origin);

        if (!publicPath && isPlatformPreviewOrigin(origin) && !isAllowedSandboxDashboard) {
          return Effect.succeed(
            HttpServerResponse.empty({ status: 403, headers: { "cache-control": "no-store" } }),
          );
        }

        return corsForUrl(request.url)(httpEffect).pipe(
          Effect.locally(
            CurrentProduct,
            isMcpPath(request.url) || isMcpAuthPath(request.url)
              ? "mcp"
              : normalizeProduct(request.headers[PRODUCT_HEADER]),
          ),
        );
      }),
    ),
  { global: true },
);
