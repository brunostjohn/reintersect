import { DEV } from "esm-env";

const { env } = import.meta as ImportMeta & {
  env?: Record<string, string | boolean | undefined>;
};
const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = env?.APP_DEPLOYMENT_ENV as string | undefined;
  if (subdomain === "production") {
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  }
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const API_URL = DEV
  ? `http://localhost:${env?.VITE_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");

export const getAssetUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};
