import { isDevice } from "expo-device";

const stage = process.env.EXPO_PUBLIC_APP_STAGE ?? process.env.EXPO_APP_STAGE;

export const dev = stage === "development" || process.env.NODE_ENV === "development";

const resolveAuthCookiePrefix = () => {
  if (dev) return "reintersect-localdev";
  if (stage === "production") return "reintersect";
  return "reintersect-staging";
};

export const AUTH_COOKIE_PREFIX = resolveAuthCookiePrefix();

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = stage as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

const physicalDeviceUrl = (url: string | undefined) => (isDevice && url ? url : undefined);

export const API_URL = dev
  ? (physicalDeviceUrl(process.env.EXPO_PUBLIC_DEVICE_API_URL) ??
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.STACK_BACKEND_URL ??
    "http://localhost:3000")
  : resolveRootSubdomain("api");

export const DASHBOARD_URL = dev
  ? (process.env.EXPO_PUBLIC_DASHBOARD_URL ??
    process.env.STACK_DASHBOARD_URL ??
    "http://localhost:5173")
  : resolveRootSubdomain("dashboard");

export const ZERO_URL = dev
  ? (physicalDeviceUrl(process.env.EXPO_PUBLIC_DEVICE_ZERO_URL) ??
    process.env.EXPO_PUBLIC_ZERO_URL ??
    process.env.STACK_ZERO_URL ??
    "http://localhost:4848")
  : resolveRootSubdomain("panopticon");

export const MEILISEARCH_URL = dev
  ? (physicalDeviceUrl(process.env.EXPO_PUBLIC_DEVICE_MEILISEARCH_URL) ??
    process.env.EXPO_PUBLIC_MEILISEARCH_URL ??
    process.env.STACK_MEILISEARCH_URL ??
    "http://localhost:7700")
  : resolveRootSubdomain("sherlock");

const resolveShareUrl = () => {
  if (dev)
    return (
      process.env.EXPO_PUBLIC_SHARE_URL ?? process.env.STACK_SHARED_URL ?? "http://localhost:5178"
    );
  if (stage === "production") return "https://shared.reintersect.com";
  return `https://${stage}.shared-internal.corp.reintersect.com`;
};

export const SHARE_URL = resolveShareUrl();
