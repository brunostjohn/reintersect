const resolveRootSubdomain = (resource: string) => {
  const subdomain = import.meta.env.APP_RELEASE_TYPE;
  if (subdomain === "prod") return `https://${resource}.cdn.reintersect.com`;
  return `https://${subdomain}.${resource}.cdn-internal.corp.reintersect.com`;
};

const resolveAppSubdomain = (resource: string) => {
  const subdomain = import.meta.env.APP_RELEASE_TYPE;
  if (subdomain === "prod" && resource === "app") return "https://app.reintersect.com";
  if (subdomain === "prod") return `https://${resource}.reintersect.com`;
  return `https://${subdomain}.${resource === "app" ? "dashboard" : resource}-internal.corp.reintersect.com`;
};

export const UPDATE_BASE_URL =
  import.meta.env.APP_RELEASE_TYPE === "prod"
    ? "https://desktop.reintersect.com"
    : "https://dev.desktop-internal.corp.reintersect.com";

export const APP_URL = resolveAppSubdomain("app");

export const API_URL = resolveAppSubdomain("api");
