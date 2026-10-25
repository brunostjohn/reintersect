import { Schema } from "effect";

export const PREVIEW_GATEWAY_PORT = 3199;
export const HARNESS_BRIDGE_PORT = 3198;
export const SANDBOX_EXPOSED_PORTS = [PREVIEW_GATEWAY_PORT, HARNESS_BRIDGE_PORT] as const;
export const PREVIEW_CONTROL_CONTRACT_VERSION = 1;
export const PREVIEW_IDLE_LEASE_MS = 30 * 60 * 1000;
export const PREVIEW_MAX_SESSION_MS = 8 * 60 * 60 * 1000;
export const PREVIEW_REAUTHORIZE_MS = 60 * 1000;
export const PREVIEW_SECRET_HEADER = "X-Reintersect-Preview-Secret";
export const PREVIEW_PORT_HEADER = "X-Reintersect-Preview-Port";
export const PREVIEW_PROTOCOL_HEADER = "X-Reintersect-Preview-Protocol";
export const PREVIEW_HOST_HEADER = "X-Reintersect-Preview-Host";
export const PREVIEW_VIEWER_HEADER = "X-Reintersect-Preview-Viewer";
export const PREVIEW_GRANT_COOKIE_SUFFIX = "preview_grant";
export const PREVIEW_GRANT_REFRESH_MS = 15 * 1000;

export const PREVIEW_RESERVED_PORTS = [
  PREVIEW_GATEWAY_PORT,
  HARNESS_BRIDGE_PORT,
  2019,
  22,
  2375,
  2376,
] as const;

export const PREVIEW_ROOTS = {
  production: "previews.reintersect.com",
  staging: "staging.previews.corp.reintersect.com",
} as const;

export const PreviewProtocol = Schema.Literal("http", "https");
export type PreviewProtocol = typeof PreviewProtocol.Type;

export const PreviewPort = Schema.Int.pipe(
  Schema.between(1024, 65_535),
  Schema.filter((port) => !PREVIEW_RESERVED_PORTS.some((reserved) => reserved === port)),
);

export const PREVIEW_PATH_MAX_LENGTH = 2048;

export const PreviewPath = Schema.String.pipe(
  Schema.pattern(/^\/(?![/\\])/u),
  Schema.maxLength(PREVIEW_PATH_MAX_LENGTH),
);
export type PreviewPath = typeof PreviewPath.Type;

export const PREVIEW_BRIDGE_PATH = "/__reintersect/preview-bridge.js";
export const PREVIEW_LOCATION_MESSAGE = "reintersect:preview-location";

export const PreviewNavigationType = Schema.Literal("push", "replace", "reload", "traverse");
export type PreviewNavigationType = typeof PreviewNavigationType.Type;

export const PreviewLocationMessage = Schema.Struct({
  type: Schema.Literal(PREVIEW_LOCATION_MESSAGE),
  path: PreviewPath,
  navigation: PreviewNavigationType,
  delta: Schema.optional(Schema.Int),
});
export type PreviewLocationMessage = typeof PreviewLocationMessage.Type;

export const PreviewAuthorizationRequest = Schema.Struct({
  hostname: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(253)),
  origin: Schema.NullOr(Schema.String),
  purpose: Schema.Literal("request", "preflight"),
});
export type PreviewAuthorizationRequest = typeof PreviewAuthorizationRequest.Type;

export const PreviewTarget = Schema.Struct({
  origin: Schema.String,
  port: PreviewPort,
  protocol: PreviewProtocol,
  secret: Schema.String.pipe(Schema.minLength(1)),
});
export type PreviewTarget = typeof PreviewTarget.Type;

export const PreviewRedirectOrigin = Schema.Struct({
  port: PreviewPort,
  protocol: PreviewProtocol,
  origin: Schema.String,
});
export type PreviewRedirectOrigin = typeof PreviewRedirectOrigin.Type;

export const PreviewAuthorizationResponse = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("authorized"),
    target: PreviewTarget,
    allowedOrigin: Schema.NullOr(Schema.String),
    redirectOrigins: Schema.Array(PreviewRedirectOrigin),
  }),
  Schema.Struct({ status: Schema.Literal("login") }),
  Schema.Struct({
    status: Schema.Literal("unavailable"),
    reason: Schema.Literal("not_found", "forbidden", "waiting_for_server", "stopped", "expired"),
  }),
  Schema.Struct({
    status: Schema.Literal("preflight"),
    allowedOrigin: Schema.NullOr(Schema.String),
  }),
);
export type PreviewAuthorizationResponse = typeof PreviewAuthorizationResponse.Type;

const normalizeLabel = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");

interface CreatePreviewHostnameOptions {
  readonly port: number;
  readonly branch: string;
  readonly workspace: string;
  readonly shortId: string;
  readonly root: string;
}

export const createPreviewHostname = (options: CreatePreviewHostnameOptions) => {
  const port = Schema.decodeUnknownSync(PreviewPort)(options.port);
  const suffix = Schema.decodeUnknownSync(Schema.String.pipe(Schema.pattern(/^[a-z0-9]{6,16}$/u)))(
    options.shortId,
  );
  const branch = normalizeLabel(options.branch.replace(/^reintersect\//u, "")) || "work";
  const workspace = normalizeLabel(options.workspace) || "workspace";
  const readableLength = 63 - String(port).length - suffix.length - 3;
  const workspaceLength = Math.min(workspace.length, Math.floor(readableLength / 2));
  const readableBranch = branch.slice(0, readableLength - workspaceLength).replace(/-+$/u, "");
  const readableWorkspace = workspace.slice(0, workspaceLength).replace(/-+$/u, "");
  const root = Schema.decodeUnknownSync(
    Schema.String.pipe(Schema.pattern(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u)),
  )(options.root);

  return `${port}-${readableBranch}-${readableWorkspace}-${suffix}.${root}`;
};

export const isPreviewHostname = (hostname: string, root: string) => {
  const suffix = `.${root}`;
  const label = hostname.slice(0, -suffix.length);

  return hostname.endsWith(suffix) && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label);
};
