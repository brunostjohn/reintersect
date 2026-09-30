import type { RuntimeLocation } from "$lib/types";
import { rootSubdomainFor } from "@reintersect/effect/clientUtils";

const PORTLESS_HTTPS_PORT = "1355";

const STACK_SHARED_HOST = /^shared\.[a-z0-9]+(?:-[a-z0-9]+)*\.reintersect\.local$/u;

export const BACKEND_PROXY_PATH = "/__api";

const isPortlessStackLocation = ({ hostname, port, protocol }: RuntimeLocation) =>
  protocol === "https:" && port === PORTLESS_HTTPS_PORT && STACK_SHARED_HOST.test(hostname);

interface SharedLocationOptions {
  readonly deploymentEnvironment: string;
  readonly location: RuntimeLocation;
}

export const resolveBrowserBackendUrl = ({
  deploymentEnvironment,
  location,
}: SharedLocationOptions) => {
  if (deploymentEnvironment === "" || isPortlessStackLocation(location)) {
    return `${location.origin}${BACKEND_PROXY_PATH}`;
  }

  return rootSubdomainFor("api", deploymentEnvironment);
};

export const resolveShareOrigin = ({ deploymentEnvironment, location }: SharedLocationOptions) => {
  if (deploymentEnvironment === "") return location.origin;

  return rootSubdomainFor("shared", deploymentEnvironment);
};

export const backendUrlFor = (location: RuntimeLocation) =>
  resolveBrowserBackendUrl({ deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV, location });

export const browserBackendUrl = () => backendUrlFor(globalThis.location);
