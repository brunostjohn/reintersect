import { DEV } from "esm-env";

const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV as string | undefined;

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  if (deploymentEnvironment === "production") {
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  }
  return `https://${deploymentEnvironment}.${resource}-internal.corp.reintersect.com`;
};

const resolveDevHost = () => {
  if (typeof window === "undefined") return "localhost";
  return window.location.hostname || "localhost";
};

const devHost = resolveDevHost();
const isLocal = DEV || import.meta.env.VITE_PLAYWRIGHT || deploymentEnvironment === "undeployed";

export const API_URL = isLocal
  ? `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");

export const getAssetUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};
