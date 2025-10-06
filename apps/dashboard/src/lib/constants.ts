import { dev } from "$app/environment";

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = import.meta.env.APP_DEPLOYMENT_ENV as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const API_URL = dev ? "http://localhost:3000" : resolveRootSubdomain("api");

export const DASHBOARD_URL = dev ? "http://localhost:5173" : resolveRootSubdomain("dashboard");

export const ZERO_URL = dev ? "http://localhost:4848" : resolveRootSubdomain("panopticon");

export const MEILISEARCH_URL = dev ? "http://localhost:7700" : resolveRootSubdomain("sherlock");
