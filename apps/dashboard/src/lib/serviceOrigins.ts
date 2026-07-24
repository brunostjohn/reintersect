export interface RuntimeLocation {
  hostname: string;
  origin: string;
  port: string;
  protocol: string;
}

export type ServiceName = "api" | "dashboard" | "search" | "zero";

const PORTLESS_DASHBOARD_HOST = "dashboard.reintersect.localhost";
const PORTLESS_HTTPS_PORT = "1355";

const DEPLOYED_SUBDOMAINS: Record<ServiceName, string> = {
  api: "api",
  dashboard: "dashboard",
  search: "sherlock",
  zero: "panopticon",
};

export const isPortlessDashboardLocation = (location: RuntimeLocation) =>
  location.protocol === "https:" &&
  location.hostname === PORTLESS_DASHBOARD_HOST &&
  location.port === PORTLESS_HTTPS_PORT;

interface ResolveServiceOriginOptions {
  deploymentEnvironment: string;
  location: RuntimeLocation | undefined;
  service: ServiceName;
}

export const resolveServiceOrigin = ({
  deploymentEnvironment,
  location,
  service,
}: ResolveServiceOriginOptions) => {
  if (location && isPortlessDashboardLocation(location)) {
    if (service === "dashboard") return location.origin;
    return `https://${service}.reintersect.localhost:${location.port}`;
  }

  if (deploymentEnvironment === "production") {
    const subdomain = service === "dashboard" ? "app" : DEPLOYED_SUBDOMAINS[service];
    return `https://${subdomain}.reintersect.com`;
  }

  return `https://${deploymentEnvironment}.${DEPLOYED_SUBDOMAINS[service]}-internal.corp.reintersect.com`;
};
