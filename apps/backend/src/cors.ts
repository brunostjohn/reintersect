import { HttpLayerRouter, HttpMiddleware, HttpServerRequest } from "@effect/platform";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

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
  /(.*\.reintersect\.com$)|(app:\/\/.*)/.test(origin);

const internalCors = HttpMiddleware.cors({
  allowedOrigins: dev ? devAllowedOrigin : productionAllowedOrigin,
  allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "SUBSCRIBE", "CALL"],
  credentials: true,
  maxAge: CORS_MAX_AGE_SECONDS,
});

const publicCors = HttpMiddleware.cors({
  allowedOrigins: ["*"],
  allowedMethods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["authorization", "content-type"],
  credentials: false,
  maxAge: CORS_MAX_AGE_SECONDS,
});

export const isPublicApiPath = (url: string) => /^\/v0(?:\/|\?|$)/u.test(url);

const corsForUrl = (url: string) => (isPublicApiPath(url) ? publicCors : internalCors);

export const CorsMiddleware = HttpLayerRouter.middleware(
  (httpEffect) =>
    HttpServerRequest.HttpServerRequest.pipe(
      Effect.flatMap((request) => corsForUrl(request.url)(httpEffect)),
    ),
  { global: true },
);
