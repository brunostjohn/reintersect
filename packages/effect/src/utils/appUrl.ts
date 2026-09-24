import { dev } from "#utils/dev";

export type RootResource = "api" | "dashboard" | "panopticon";

export const rootSubdomainFor = (resource: RootResource, stage: string) => {
  if (stage === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${stage}.${resource}-internal.corp.reintersect.com`;
};

export const resolveRootSubdomain = (resource: RootResource) =>
  rootSubdomainFor(resource, process.env.APP_STAGE as string);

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
