/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { DOMAIN, CLOUDFLARE_ZONE_ID, INTERNAL_PFX } = await import("../constants");

const hermes = new sst.aws.Bucket("HermesBucket", {
  access: "public",
});

const hermesRouter = new sst.aws.Router("HermesRouter", {
  domain: {
    name:
      $app.stage === "production"
        ? `hermes.cdn.${DOMAIN}`
        : `${$app.stage}.hermes.cdn${INTERNAL_PFX}.${DOMAIN}`,
    dns: sst.cloudflare.dns({
      zone: CLOUDFLARE_ZONE_ID,
    }),
  },
});
hermesRouter.routeBucket("/", hermes);

export { hermes, hermesRouter };
