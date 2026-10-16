import type { McpAuth, McpRequestExtra } from "#mcp/types";
import type { AppSpec, McpSpec } from "./specTypes";
import { REINTERSECT_APP_FORWARDED_APP_HEADER } from "@reintersect/api/apps/runtime";
import { Effect, Either, Option, Predicate, Schema } from "effect";
import { tokenInvalid } from "#mcp/errors";
import { bearerOf, verifyCallToken } from "#mcp/token";
import { ReintersectAppHandlerFailedError } from "./errors";
import { invokeHandler } from "./handlers";
import { hostedRuntime } from "./installSession";
import { apiBaseUrl, hostedRootOf, mcpUrlOf } from "./paths";

interface ServeMcpOptions {
  readonly app: AppSpec;
  readonly mcp: McpSpec;
  readonly request: Request;
  readonly path: string;
}

const HANDLER = "The MCP handler";

export const MCP_AUTH_MODES = [
  "oauth",
  "reintersect",
  "none",
] as const satisfies ReadonlyArray<McpAuth>;

export const isMcpAuth = Schema.is(Schema.Literal(...MCP_AUTH_MODES));

const unauthorized = () =>
  new Response(
    JSON.stringify({
      error: "invalid_token",
      error_description: "This MCP server needs a valid Reintersect token.",
    }),
    {
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "www-authenticate": 'Bearer error="invalid_token"',
      },
    },
  );

const keysUnavailable = () =>
  new Response(
    JSON.stringify({
      error: "temporarily_unavailable",
      error_description: "Reintersect signing keys could not be loaded.",
    }),
    { status: 503, headers: { "content-type": "application/json; charset=utf-8" } },
  );

const relativeRequest = (request: Request, path: string) => {
  const url = new URL(request.url);

  if (url.pathname === path) return request;

  return new Request(new URL(`${path}${url.search}`, url.origin), request);
};

const appIdOf = (mcp: McpSpec, request: Request) =>
  Option.match(Option.fromNullable(mcp.appId), {
    onSome: Effect.succeed,
    onNone: () =>
      Effect.map(hostedRuntime, (hosted) =>
        hosted
          ? (request.headers.get(REINTERSECT_APP_FORWARDED_APP_HEADER) ?? undefined)
          : undefined,
      ),
  });

const authenticate = Effect.fn("ReintersectApp.authenticateMcp")(function* ({
  app,
  mcp,
  request,
}: ServeMcpOptions) {
  const token = yield* Either.fromOption(bearerOf(request), () => tokenInvalid("Missing"));

  return yield* verifyCallToken({
    token,
    audience: mcpUrlOf(app.options, hostedRootOf(request)),
    issuer: yield* apiBaseUrl,
    keyring: mcp.keyring,
    appId: yield* appIdOf(mcp, request),
  });
});

const extraOf = (options: ServeMcpOptions) =>
  options.mcp.auth === "reintersect"
    ? Effect.map(authenticate(options), (authInfo): McpRequestExtra => ({ authInfo }))
    : Effect.succeed<McpRequestExtra>({});

export const serveMcp = (options: ServeMcpOptions) =>
  extraOf(options).pipe(
    Effect.flatMap((extra) =>
      invokeHandler(HANDLER, () =>
        options.mcp.serve(relativeRequest(options.request, options.path), extra),
      ),
    ),
    Effect.filterOrFail(
      (result): result is Response => result instanceof Response,
      () =>
        new ReintersectAppHandlerFailedError({
          message: `${HANDLER} did not return a Response.`,
          handler: HANDLER,
        }),
    ),
    Effect.catchTag("ReintersectTokenInvalidError", ({ reason }) =>
      Effect.logWarning("Rejected an MCP request", { reason }).pipe(
        Effect.as(reason === "KeysUnavailable" ? keysUnavailable() : unauthorized()),
      ),
    ),
    Effect.withSpan("ReintersectApp.mcp"),
  );

const hasFetch = (value: unknown): value is { readonly fetch: McpSpec["serve"] } =>
  Predicate.hasProperty(value, "fetch") && Predicate.isFunction(value.fetch);

export const mcpHandlerOf = (handler: unknown): McpSpec["serve"] => {
  if (Predicate.isFunction(handler)) return (request, extra) => handler(request, extra);
  if (hasFetch(handler)) return (request, extra) => handler.fetch(request, extra);

  throw new TypeError("addMcp needs a fetch-style MCP handler or an object with fetch().");
};
