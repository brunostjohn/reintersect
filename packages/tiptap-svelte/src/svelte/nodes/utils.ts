import { DEV } from "esm-env";

const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV as string | undefined;
const STACK_DASHBOARD_HOST = /^dashboard\.([a-z0-9]+(?:-[a-z0-9]+)*\.reintersect\.local)$/u;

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

const resolveDevProtocol = () => {
  if (typeof window === "undefined") return undefined;
  return window.location.protocol;
};

const devHost = resolveDevHost();
const isLocal = DEV || import.meta.env.VITE_PLAYWRIGHT || deploymentEnvironment === "undeployed";

const resolveLocalApiUrl = () => {
  const stackDomain = STACK_DASHBOARD_HOST.exec(devHost)?.[1];
  if (stackDomain && resolveDevProtocol() === "https:") {
    const proxyPort = typeof window !== "undefined" && window.location.port;
    if (proxyPort === "1355") return `${window.location.origin}/__api`;
  }
  if (import.meta.env.VITE_STACK_BACKEND_URL) return import.meta.env.VITE_STACK_BACKEND_URL;
  return `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "3007" : "3000"}`;
};

export const API_URL = isLocal ? resolveLocalApiUrl() : resolveRootSubdomain("api");

export const getAssetUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};

export const getVideoThumbnailUrl = (fileUploadId: string, seconds?: number) => {
  const url = `${API_URL}/video/${fileUploadId}/thumbnail`;
  return seconds === undefined ? url : `${url}?time=${Math.floor(seconds)}`;
};
