import { dev } from "#utils/dev";

export const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon") => {
  const subdomain = process.env.APP_STAGE as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

interface DevPorts {
  development: string;
  playwright: string;
}

const resolveDevUrl = (environmentVariable: "BACKEND_URL" | "DASHBOARD_URL", ports: DevPorts) =>
  process.env[environmentVariable] ??
  `http://localhost:${process.env.IN_PLAYWRIGHT ? ports.playwright : ports.development}`;

export const appUrl = dev
  ? resolveDevUrl("DASHBOARD_URL", { development: "5173", playwright: "5177" })
  : resolveRootSubdomain("dashboard");

export const backendUrl = dev
  ? resolveDevUrl("BACKEND_URL", { development: "3000", playwright: "3007" })
  : resolveRootSubdomain("api");

export const CODING_CACHE_PROXY_PATH = "/coding-cache-proxy";

export const codingCacheProxyUrl = `${backendUrl}${CODING_CACHE_PROXY_PATH}`;
