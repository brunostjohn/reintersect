export const dev =
  process.env.EXPO_APP_STAGE === "development" ||
  process.env.EXPO_IN_E2E === "1" ||
  process.env.NODE_ENV === "development";

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = process.env.EXPO_APP_STAGE as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const API_URL = dev
  ? (process.env.STACK_BACKEND_URL ??
    `http://localhost:${process.env.EXPO_IN_E2E === "1" ? "3007" : "3000"}`)
  : resolveRootSubdomain("api");

export const DASHBOARD_URL = dev
  ? (process.env.STACK_DASHBOARD_URL ??
    `http://localhost:${process.env.EXPO_IN_E2E === "1" ? "5177" : "5173"}`)
  : resolveRootSubdomain("dashboard");

export const ZERO_URL = dev
  ? (process.env.STACK_ZERO_URL ??
    `http://localhost:${process.env.EXPO_IN_E2E === "1" ? "4747" : "4848"}`)
  : resolveRootSubdomain("panopticon");

export const MEILISEARCH_URL = dev
  ? (process.env.STACK_MEILISEARCH_URL ??
    `http://localhost:${process.env.EXPO_IN_E2E === "1" ? "7707" : "7700"}`)
  : resolveRootSubdomain("sherlock");
