const resolveRootSubdomain = (resource: string) => {
  const subdomain = import.meta.env.APP_RELEASE_TYPE;
  if (subdomain === "prod") return `https://${resource}.cdn.reintersect.com`;
  return `https://${subdomain}.${resource}.cdn-internal.corp.reintersect.com`;
};

export const UPDATE_BASE_URL = resolveRootSubdomain("hermes");
