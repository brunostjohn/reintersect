import { dev as svelteDev } from "$app/environment";

export const dev = svelteDev || import.meta.env.VITE_PLAYWRIGHT;

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = import.meta.env.APP_DEPLOYMENT_ENV as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

const resolveDevHost = () => {
  if (typeof window === "undefined") return "localhost";
  return window.location.hostname || "localhost";
};

const devHost = resolveDevHost();

export const API_URL = dev
  ? `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");

export const DASHBOARD_URL = dev
  ? `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "5177" : "5173"}`
  : resolveRootSubdomain("dashboard");

export const ZERO_URL = dev
  ? `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "4747" : "4848"}`
  : resolveRootSubdomain("panopticon");

export const MEILISEARCH_URL = dev
  ? `http://${devHost}:${import.meta.env.VITE_PLAYWRIGHT ? "7707" : "7700"}`
  : resolveRootSubdomain("sherlock");
