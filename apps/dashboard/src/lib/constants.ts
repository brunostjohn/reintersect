import { dev as svelteDev } from "$app/environment";
import {
  isPortlessDashboardLocation,
  resolveServiceOrigin,
  type ServiceName,
} from "$lib/serviceOrigins";

const resolveRuntimeLocation = () => {
  if (typeof globalThis.location === "undefined") return undefined;
  return globalThis.location;
};

const runtimeLocation = resolveRuntimeLocation();
const devHost = runtimeLocation?.hostname || "localhost";
const isPlaywright = String(import.meta.env.VITE_PLAYWRIGHT) === "true";
const isPortlessDev = runtimeLocation ? isPortlessDashboardLocation(runtimeLocation) : false;
const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed";

export const dev = svelteDev || isPlaywright;
export const localRuntime = dev || isPortlessDev;

const resolveServiceUrl = (service: ServiceName, devPort: string) => {
  if (dev && !isPortlessDev) return `http://${devHost}:${devPort}`;
  return resolveServiceOrigin({ deploymentEnvironment, location: runtimeLocation, service });
};

export const API_URL = resolveServiceUrl("api", isPlaywright ? "3007" : "3000");

export const DASHBOARD_URL = resolveServiceUrl("dashboard", isPlaywright ? "5177" : "5173");

export const ZERO_URL = resolveServiceUrl("zero", isPlaywright ? "4747" : "4848");

export const MEILISEARCH_URL = resolveServiceUrl("search", isPlaywright ? "7707" : "7700");
