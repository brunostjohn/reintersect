/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { redis } = await import("../redis");
const { database } = await import("../database");
const { apollo, aphrodite, keypairId } = await import("../buckets");
const {
  cloudfrontPublicKeyBase64Encoded,
  cloudfrontPrivateKeyBase64Encoded,
  aiKey,
  aiProvider,
  aiSummaryModel,
  betterAuthSecret,
  featurebaseJwtSecret,
  featurebaseHashKey,
  googleClientId,
  googleClientSecret,
  intercomApiSecret,
  intercomHmacKey,
  posthogApiToken,
  resendApiKey,
  sentryDsn,
  sentryOrg,
  sentryProjectId,
  stripeSecretKey,
  stripeWebhookSecret,
  meilisearchMasterKey,
  meilisearchUrl,
  meilisearchSearchApiKey,
  meilisearchSearchApiKeyUid,
  axiomToken,
  retoolRpcResourceId,
  retoolRpcToken,
} = await import("../secrets");
const { aphroditeRouter, apolloRouter } = await import("../buckets");
const { commitHash } = await import("../commitHash");
const { cluster } = await import("../cluster");
const { privateAlb } = await import("../meilisearch");
const { lbTargetGroup } = await import("./lbTargetGroup");
const { CLOUDFLARE_ZONE_ID, DOMAIN, INTERNAL_PFX } = await import("../constants");

const backendService = new sst.aws.Service("BackendService", {
  dev: {
    url: "http://localhost:3000",
    command: "sh -c 'cd apps/backend && bun run --watch src/index.ts'",
  },
  link: [
    redis,
    database,
    apollo,
    aphrodite,
    keypairId,
    cloudfrontPublicKeyBase64Encoded,
    cloudfrontPrivateKeyBase64Encoded,
    aiKey,
    aiProvider,
    aiSummaryModel,
    betterAuthSecret,
    featurebaseJwtSecret,
    featurebaseHashKey,
    googleClientId,
    googleClientSecret,
    intercomApiSecret,
    intercomHmacKey,
    posthogApiToken,
    resendApiKey,
    sentryDsn,
    sentryOrg,
    sentryProjectId,
    stripeSecretKey,
    stripeWebhookSecret,
    aphroditeRouter,
    apolloRouter,
    meilisearchMasterKey,
    meilisearchUrl,
    meilisearchSearchApiKey,
    meilisearchSearchApiKeyUid,
    axiomToken,
    retoolRpcResourceId,
    retoolRpcToken,
  ],
  cluster,
  image: {
    context: "../../",
    dockerfile: "apps/backend/Dockerfile",
  },
  health: {
    command: ["CMD-SHELL", "curl -f http://localhost:3000/healthz || exit 1"],
    interval: "30 seconds",
    timeout: "5 seconds",
    retries: 3,
    startPeriod: "10 seconds",
  },
  transform: {
    service: (args) => {
      // @ts-expect-error - this works but its a lil hacky
      args.loadBalancers.apply((s) =>
        s.push({
          targetGroupArn: lbTargetGroup.arn,
          containerName: "BackendService",
          containerPort: 3000,
        }),
      );
    },
    target: {
      stickiness: {
        enabled: true,
        type: "lb_cookie",
        cookieDuration: 120,
      },
      healthCheck: {
        path: "/healthz",
        protocol: "HTTP",
        interval: 30,
        timeout: 3,
        healthyThreshold: 2,
        unhealthyThreshold: 2,
      },
    },
  },
  loadBalancer: {
    domain: {
      name:
        $app.stage === "production"
          ? `api.${DOMAIN}`
          : `${$app.stage}.api${INTERNAL_PFX}.${DOMAIN}`,
      dns: sst.cloudflare.dns({
        zone: CLOUDFLARE_ZONE_ID,
      }),
    },
    rules: [
      { listen: "443/https", forward: "3000/http" },
      {
        listen: "80/http",
        redirect: "443/https",
      },
    ],
  },
  memory: "2 GB",
  cpu: "1 vCPU",
  architecture: "arm64",
  scaling: {
    cpuUtilization: 60,
    min: $app.stage === "production" ? 2 : 1,
    max: $app.stage === "production" ? 4 : 1,
  },
  capacity: $app.stage === "production" ? undefined : "spot",
  environment: {
    APP_ENV: "production",
    BETTER_AUTH_URL:
      $app.stage === "production"
        ? `https://api.${DOMAIN}`
        : `https://${$app.stage}.api${INTERNAL_PFX}.${DOMAIN}`,
    GIT_VERSION_HASH: `${$app.stage === "production" ? "" : `nonprod-${$app.stage}-`}${commitHash}`,
    APP_STAGE: $app.stage,
    MEILISEARCH_URL:
      $app.stage === "dev" || $app.stage === "production"
        ? $interpolate`http://${privateAlb.loadBalancer.dnsName}`
        : "http://localhost:7700",
    AXIOM_DATASET: `${$app.stage}-reintersect-backend`,
    WORKFLOW_TARGET_WORLD: "@workflow/world-postgres",
    WORKFLOW_POSTGRES_URL: $interpolate`postgresql://${database.username}:${database.password}@${database.host}:${database.port}/${database.database}`,
    WORKFLOW_POSTGRES_JOB_PREFIX: "workflow_",
    WORKFLOW_POSTGRES_WORKER_CONCURRENCY: "10",
    WORKFLOW_EMBEDDED_BASE_URL: "http://localhost:3000",
  },
  wait: true,
});

export { backendService };
