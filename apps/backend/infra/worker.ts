/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { redis } = await import("./redis");
const { database } = await import("./database");
const { apollo, aphrodite, keypairId } = await import("./buckets");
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
} = await import("./secrets");
const { aphroditeRouter, apolloRouter } = await import("./buckets");
const { commitHash } = await import("./commitHash");
const { cluster } = await import("./cluster");
const { DOMAIN, INTERNAL_PFX } = await import("./constants");
const { privateAlb } = await import("./meilisearch");

const workerService = new sst.aws.Service("WorkerService", {
  cluster,
  image: {
    context: "../../",
    dockerfile: "apps/backend/Dockerfile.worker",
  },
  dev: {
    command: "sh -c 'cd apps/backend && bun run --watch src/worker/index.ts'",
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
  environment: {
    APP_ENV: "production",
    BETTER_AUTH_URL:
      $app.stage === "production"
        ? `https://api.${DOMAIN}`
        : `https://${$app.stage}.api${INTERNAL_PFX}.${DOMAIN}`,
    GIT_VERSION_HASH: `${$app.stage === "production" ? "" : `nonprod-${$app.stage}-`}${commitHash}`,
    APP_STAGE: $app.stage,
    REINTERSECT_WORKER: "1",
    MEILISEARCH_URL:
      $app.stage === "local-dev"
        ? "http://localhost:7700"
        : $interpolate`http://${privateAlb.loadBalancer.dnsName}`,
    AXIOM_DATASET: `${$app.stage}-reintersect-worker`,
  },
  health: {
    command: ["CMD-SHELL", "curl -f http://localhost:3001/healthz || exit 1"],
    interval: "30 seconds",
    timeout: "5 seconds",
    retries: 3,
    startPeriod: "10 seconds",
  },
  memory: "1 GB",
  cpu: "0.5 vCPU",
  architecture: "arm64",
  scaling: {
    cpuUtilization: 60,
    min: $app.stage === "production" ? 2 : 1,
    max: $app.stage === "production" ? 4 : 1,
  },
  capacity: $app.stage === "production" ? undefined : "spot",
  wait: true,
});

export { workerService };
