import { dev } from "@/utils/dev";

export const resolveRootSubdomain = (resource: "api" | "dashboard" | "panopticon") => {
  const subdomain = process.env.APP_STAGE as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const appUrl = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`
  : resolveRootSubdomain("dashboard");

export const backendUrl = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");
