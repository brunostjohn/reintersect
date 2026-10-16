import type { AppIdentity, Ingress } from "#types";
import {
  REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER,
  REINTERSECT_APP_DISPATCH_TARGET_HEADER,
  REINTERSECT_APP_FORWARDED_APP_HEADER,
  REINTERSECT_APP_FORWARDED_INSTALL_HEADER,
  REINTERSECT_APP_FORWARDED_VERSION_HEADER,
  REINTERSECT_APP_INGRESS_HEADER,
} from "@reintersect/api/apps/runtime";
import { Option } from "effect";

const RESERVED_PREFIX = "reintersect-";
const DISPATCH_ONLY_HEADERS = new Set([
  REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER,
  REINTERSECT_APP_DISPATCH_TARGET_HEADER,
  REINTERSECT_APP_FORWARDED_APP_HEADER,
  REINTERSECT_APP_FORWARDED_INSTALL_HEADER,
  REINTERSECT_APP_FORWARDED_VERSION_HEADER,
  REINTERSECT_APP_INGRESS_HEADER,
]);
const MCP_PATH = "/mcp";
const MCP_CPU_MS = 200;
const DEFAULT_CPU_MS = 50;
const SUB_REQUESTS = 50;

interface ForwardOptions {
  readonly request: Request;
  readonly path: string;
  readonly ingress: Ingress;
  readonly identity: AppIdentity;
}

const forwardsHeader = (ingress: Ingress, name: string) =>
  ingress === "inbound" ? !name.startsWith(RESERVED_PREFIX) : !DISPATCH_ONLY_HEADERS.has(name);

export const forwardedRequest = ({ request, path, ingress, identity }: ForwardOptions) => {
  const url = new URL(request.url);
  const headers = new Headers([
    ...[...request.headers].filter(([name]) => forwardsHeader(ingress, name)),
    [REINTERSECT_APP_FORWARDED_APP_HEADER, identity.appId],
    [REINTERSECT_APP_FORWARDED_VERSION_HEADER, identity.versionId],
    [REINTERSECT_APP_INGRESS_HEADER, ingress],
    ...Option.toArray(
      Option.map(Option.fromNullable(identity.installId), (installId) => [
        REINTERSECT_APP_FORWARDED_INSTALL_HEADER,
        installId,
      ]),
    ),
  ]);

  return new Request<unknown>(
    `${url.origin}${path}${url.search}`,
    new Request(request, { headers }),
  );
};

export const invocationLimits = (path: string) => ({
  cpuMs: path === MCP_PATH || path.startsWith(`${MCP_PATH}/`) ? MCP_CPU_MS : DEFAULT_CPU_MS,
  subRequests: SUB_REQUESTS,
});
