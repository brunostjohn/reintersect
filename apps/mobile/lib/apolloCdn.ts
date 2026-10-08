export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  const subdomain =
    process.env.EXPO_PUBLIC_APP_STAGE ?? process.env.EXPO_APP_STAGE ?? ("local-dev" as string);
  if (subdomain === "production") {
    return `https://apollo.cdn.reintersect.com/${key}`;
  }

  return `https://${subdomain === "undeployed" ? "local-dev" : subdomain}.apollo.cdn-internal.corp.reintersect.com/${key}`;
};
