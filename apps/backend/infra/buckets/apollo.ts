/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { CLOUDFLARE_ZONE_ID, DOMAIN, INTERNAL_PFX } = await import("../constants");

const apollo = new sst.aws.Bucket("ApolloBucket", { access: "cloudfront" });
const apolloRouter = new sst.aws.Router("ApolloRouter", {
  domain: {
    name:
      $app.stage === "production"
        ? `apollo.cdn.${DOMAIN}`
        : `${$app.stage}.apollo.cdn${INTERNAL_PFX}.${DOMAIN}`,
    dns: sst.cloudflare.dns({
      zone: CLOUDFLARE_ZONE_ID,
    }),
  },
});
apolloRouter.routeBucket("/", apollo);

export { apollo, apolloRouter };
