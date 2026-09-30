export type RootResource = "api" | "dashboard" | "panopticon" | "shared";

export const rootSubdomainFor = (resource: RootResource, stage: string) => {
  if (stage === "production")
    return `https://${resource === "dashboard" ? "app" : resource}.reintersect.com`;
  return `https://${stage}.${resource}-internal.corp.reintersect.com`;
};
