import type { HttpServerRequest } from "@effect/platform";
import { Headers, HttpMiddleware, HttpServerResponse } from "@effect/platform";
import { Effect, Either, Option } from "effect";

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const PREFLIGHT_MAX_AGE_SECONDS = 60;

export const unavailable = (status: number, error: string) =>
  HttpServerResponse.unsafeJson({ error }, { status, headers: PRIVATE_HEADERS });

interface PreflightResponseOptions {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly allowedOrigin: string | null;
}

export const preflightResponse = ({ request, allowedOrigin }: PreflightResponseOptions) =>
  Option.fromNullable(allowedOrigin).pipe(
    Option.filter((allowed) =>
      Option.exists(Headers.get(request.headers, "origin"), (origin) => origin === allowed),
    ),
    Option.match({
      onNone: () => Effect.succeed(unavailable(403, "Origin not allowed")),
      onSome: (allowed) =>
        HttpMiddleware.cors({
          allowedOrigins: [allowed],
          credentials: true,
          maxAge: PREFLIGHT_MAX_AGE_SECONDS,
        })(Effect.succeed(unavailable(403, "Origin not allowed"))),
    }),
  );

interface LoginResponseOptions {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly publicUrl: URL;
  readonly dashboardUrl: string;
}

export const loginResponse = ({ request, publicUrl, dashboardUrl }: LoginResponseOptions) => {
  const navigation =
    request.method === "GET" &&
    !Headers.has(request.headers, "upgrade") &&
    Option.exists(Headers.get(request.headers, "sec-fetch-mode"), (mode) => mode === "navigate") &&
    Option.exists(Headers.get(request.headers, "sec-fetch-dest"), (dest) => dest === "document");
  const foreignOrigin = Option.exists(
    Headers.get(request.headers, "origin"),
    (origin) => origin !== publicUrl.origin,
  );

  if (!navigation || foreignOrigin) return unavailable(401, "Authentication required");

  const login = new URL("/auth", dashboardUrl);
  login.searchParams.set("preview", publicUrl.href);

  return HttpServerResponse.redirect(login.href, { status: 303, headers: PRIVATE_HEADERS });
};

export const gatewayUrl = (origin: string) =>
  Option.fromNullable(Either.getOrNull(Either.try(() => new URL(origin)))).pipe(
    Option.filter(
      (url) =>
        url.protocol === "https:" &&
        url.hostname.endsWith(".vercel.run") &&
        !url.port &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash,
    ),
  );
