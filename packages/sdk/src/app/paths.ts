import type { AppOptionsSpec } from "./specTypes";
import { Config, Effect, Option } from "effect";
import { DEFAULT_BASE_URL } from "#clientConfig";

export const DELIVERY_PATH = "/reintersect";
export const MCP_PATH = "/mcp";
const RESERVED_PATHS = [DELIVERY_PATH, MCP_PATH] as const;
export const REINTERSECT_APP_RUNTIME_ROOT = "reintersect.app";

export const INGRESS_HEADER = "reintersect-ingress";
const DELIVERY_SUFFIX = /\/reintersect$/u;
const TRAILING_SLASHES = /\/+$/u;

export const rootOfPath = (pathname: string) =>
  pathname.replace(TRAILING_SLASHES, "").replace(DELIVERY_SUFFIX, "");

export const appRootOf = (options: AppOptionsSpec) =>
  Option.fromNullable(options.endpoint).pipe(
    Option.filter(() => options.hosting === "self"),
    Option.map((endpoint) => rootOfPath(new URL(endpoint).pathname)),
    Option.getOrElse(() => ""),
  );

export const appPathOf = (root: string, pathname: string) => {
  if (root === "") return pathname;
  if (pathname === root) return "/";
  if (pathname.startsWith(`${root}/`)) return pathname.slice(root.length);

  return pathname;
};

export const isReservedPath = (path: string) =>
  RESERVED_PATHS.some((reserved) => path === reserved || path.startsWith(`${reserved}/`));

export const isMcpPath = (path: string) => path === MCP_PATH || path.startsWith(`${MCP_PATH}/`);

export const mcpUrlOf = (options: AppOptionsSpec, hostedRoot: string) =>
  Option.match(
    Option.filter(Option.fromNullable(options.endpoint), () => options.hosting === "self"),
    {
      onNone: () => `https://${options.slug}.${hostedRoot}${MCP_PATH}`,
      onSome: (endpoint) => {
        const url = new URL(endpoint);

        return `${url.origin}${rootOfPath(url.pathname)}${MCP_PATH}`;
      },
    },
  );

export const hostedRootOf = (request: Request) =>
  request.headers.has(INGRESS_HEADER)
    ? new URL(request.url).hostname.split(".").slice(1).join(".")
    : REINTERSECT_APP_RUNTIME_ROOT;

export const apiBaseUrl = Config.string("REINTERSECT_BASE_URL").pipe(
  Effect.orElseSucceed(() => DEFAULT_BASE_URL),
  Effect.map((url) => url.replace(TRAILING_SLASHES, "")),
);
