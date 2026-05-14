import { DEV } from "esm-env";

const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon" | "sherlock") => {
  const subdomain = import.meta.env.APP_DEPLOYMENT_ENV as string | undefined;
  if (subdomain === "production") {
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  }
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const API_URL = DEV
  ? `http://localhost:${import.meta.env.VITE_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");

export const getAssetUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};
