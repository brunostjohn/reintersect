export interface RuntimeLocation {
  hostname: string;
  origin: string;
  port: string;
  protocol: string;
}

export type ServiceName = "api" | "dashboard" | "search" | "zero";

const PORTLESS_HTTPS_PORT = "1355";
const STACK_SERVICE_HOST =
  /^(api|dashboard|search|zero)\.([a-z0-9]+(?:-[a-z0-9]+)*)\.reintersect\.localhost$/u;

const DEPLOYED_SUBDOMAINS: Record<ServiceName, string> = {
  api: "api",
  dashboard: "dashboard",
  search: "sherlock",
  zero: "panopticon",
};

const resolveStackSlug = (location: RuntimeLocation) => {
  if (location.protocol !== "https:" || location.port !== PORTLESS_HTTPS_PORT) return;

  const match = STACK_SERVICE_HOST.exec(location.hostname);
  if (match?.[1] !== "dashboard") return;
  return match[2];
};

export const isPortlessDashboardLocation = (location: RuntimeLocation) =>
  resolveStackSlug(location) !== undefined;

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
  const stackSlug = location ? resolveStackSlug(location) : undefined;
  if (location && stackSlug) {
    if (service === "dashboard") return location.origin;
    return `https://${service}.${stackSlug}.reintersect.localhost:${location.port}`;
  }

  if (deploymentEnvironment === "production") {
    const subdomain = service === "dashboard" ? "app" : DEPLOYED_SUBDOMAINS[service];
    return `https://${subdomain}.reintersect.com`;
  }

  return `https://${deploymentEnvironment}.${DEPLOYED_SUBDOMAINS[service]}-internal.corp.reintersect.com`;
};
