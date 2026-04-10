export const dev = process.env.APP_ENV !== "production" || process.env.RUNNING_IN_SST_DEV === "1";

const resolveRootSubdomain = (
  resource: "api" | "dashboard" | "panopticon" | "sherlock" | "mcp",
) => {
  const subdomain = process.env.RUNNING_IN as string;
  if (subdomain === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${subdomain}.${resource}-internal.corp.reintersect.com`;
};

export const API_URL = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "3007" : "3000"}`
  : resolveRootSubdomain("api");

export const MCP_URL = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "4007" : "4000"}`
  : resolveRootSubdomain("mcp");

export const APP_URL = dev
  ? `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`
  : resolveRootSubdomain("dashboard");
