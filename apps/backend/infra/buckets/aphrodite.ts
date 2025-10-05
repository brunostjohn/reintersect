/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const pulumi = await import("@pulumi/pulumi");
const { cdnKeyGroup } = await import("./keygroup");
const { CLOUDFLARE_ZONE_ID, DOMAIN, INTERNAL_PFX } = await import("../constants");

const aphrodite = new sst.aws.Bucket("AphroditeBucket", { access: "cloudfront" });

const aphroditeRouter = new sst.aws.Router("AphroditeRouter", {
  domain: {
    name:
      $app.stage === "production"
        ? `aphrodite.cdn.${DOMAIN}`
        : `${$app.stage}.aphrodite.cdn${INTERNAL_PFX}.${DOMAIN}`,
    dns: sst.cloudflare.dns({
      zone: CLOUDFLARE_ZONE_ID,
    }),
  },
  transform: {
    cdn: (args) => {
      args.orderedCacheBehaviors = pulumi
        .all([args.orderedCacheBehaviors, args.defaultCacheBehavior])
        .apply(([existing, defaultBehavior]) => {
          const newBehavior = {
            pathPattern: "/*",
            targetOriginId: defaultBehavior.targetOriginId,
            viewerProtocolPolicy: "redirect-to-https",
            cachePolicyId: defaultBehavior.cachePolicyId,
            originRequestPolicyId: defaultBehavior.originRequestPolicyId,
            functionAssociations: defaultBehavior?.functionAssociations,
            trustedKeyGroups: [cdnKeyGroup.id],
            allowedMethods: ["GET", "HEAD"],
            cachedMethods: ["GET", "HEAD"],
          };

          return [...(existing ?? []), newBehavior];
        });
    },
  },
});
aphroditeRouter.routeBucket("/", aphrodite);

export { aphrodite, aphroditeRouter };
