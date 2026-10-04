import type { RuntimeLocation } from "$lib/types";
import { rootSubdomainFor } from "@reintersect/effect/clientUtils";

const PORTLESS_HTTPS_PORT = "1355";

const LOCAL_DASHBOARD_ORIGIN = "http://localhost:5173";

const STACK_SHARED_HOST = /^shared\.[a-z0-9]+(?:-[a-z0-9]+)*\.reintersect\.local$/u;

export const BACKEND_PROXY_PATH = "/__api";

const isPortlessStackLocation = ({ hostname, port }: RuntimeLocation) =>
  port === PORTLESS_HTTPS_PORT && STACK_SHARED_HOST.test(hostname);

export const isProxiedStackRequest = (url: URL) =>
  url.protocol === "http:" && isPortlessStackLocation(url);

export const publicOrigin = (location: RuntimeLocation) =>
  isPortlessStackLocation(location)
    ? `https://${location.hostname}:${PORTLESS_HTTPS_PORT}`
    : location.origin;

interface SharedLocationOptions {
  readonly deploymentEnvironment: string;
  readonly location: RuntimeLocation;
}

export const resolveBrowserBackendUrl = ({
  deploymentEnvironment,
  location,
}: SharedLocationOptions) => {
  if (deploymentEnvironment === "" || isPortlessStackLocation(location)) {
    return `${publicOrigin(location)}${BACKEND_PROXY_PATH}`;
  }

  return rootSubdomainFor("api", deploymentEnvironment);
};

export const resolveShareOrigin = ({ deploymentEnvironment, location }: SharedLocationOptions) => {
  if (deploymentEnvironment === "") return publicOrigin(location);

  return rootSubdomainFor("shared", deploymentEnvironment);
};

interface DashboardOriginOptions {
  readonly deploymentEnvironment: string;
  readonly stackDashboardUrl: string;
}

export const resolveDashboardOrigin = ({
  deploymentEnvironment,
  stackDashboardUrl,
}: DashboardOriginOptions) => {
  if (deploymentEnvironment !== "") return rootSubdomainFor("dashboard", deploymentEnvironment);

  return stackDashboardUrl === "" ? LOCAL_DASHBOARD_ORIGIN : stackDashboardUrl.replace(/\/+$/u, "");
};

export const backendUrlFor = (location: RuntimeLocation) =>
  resolveBrowserBackendUrl({ deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV, location });

export const shareOriginFor = (location: RuntimeLocation) =>
  resolveShareOrigin({ deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV, location });

export const dashboardOrigin = () =>
  resolveDashboardOrigin({
    deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV,
    stackDashboardUrl: import.meta.env.STACK_DASHBOARD_URL,
  });

export const browserBackendUrl = () => backendUrlFor(globalThis.location);
