/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const cloudfrontPublicKeyBase64Encoded = new sst.Secret(
  "CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED",
  process.env.CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED,
);
const cloudfrontPrivateKeyBase64Encoded = new sst.Secret(
  "CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED",
  process.env.CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED,
);

const aiKey = new sst.Secret("AI_KEY", process.env.AI_KEY);
const aiProvider = new sst.Secret("AI_PROVIDER", "openrouter");
const aiSummaryModel = new sst.Secret("AI_SUMMARY_MODEL", "openai/gpt-4o-mini-2024-07-18");
const betterAuthSecret = new sst.Secret("BETTER_AUTH_SECRET", process.env.BETTER_AUTH_SECRET);
const featurebaseJwtSecret = new sst.Secret(
  "FEATUREBASE_JWT_SECRET",
  process.env.FEATUREBASE_JWT_SECRET,
);
const featurebaseHashKey = new sst.Secret(
  "FEATUREBASE_USER_HASH_KEY",
  process.env.FEATUREBASE_USER_HASH_KEY,
);
const googleClientId = new sst.Secret("GOOGLE_CLIENT_ID", process.env.GOOGLE_CLIENT_ID);
const googleClientSecret = new sst.Secret("GOOGLE_CLIENT_SECRET", process.env.GOOGLE_CLIENT_SECRET);
const intercomApiSecret = new sst.Secret("INTERCOM_API_SECRET", process.env.INTERCOM_API_SECRET);
const intercomHmacKey = new sst.Secret("INTERCOM_HMAC_KEY", process.env.INTERCOM_HMAC_KEY);
const posthogApiToken = new sst.Secret("POSTHOG_API_TOKEN", process.env.POSTHOG_API_TOKEN);
const resendApiKey = new sst.Secret("RESEND_API_KEY", process.env.RESEND_API_KEY);
const sentryDsn = new sst.Secret("SENTRY_DSN", process.env.SENTRY_DSN);
const sentryOrg = new sst.Secret("SENTRY_ORG", process.env.SENTRY_ORG);
const sentryProjectId = new sst.Secret("SENTRY_PROJECT_ID", process.env.SENTRY_PROJECT_ID);
const stripeSecretKey = new sst.Secret("STRIPE_SECRET_KEY_V2", process.env.STRIPE_SECRET_KEY_V2);
const stripeWebhookSecret = new sst.Secret(
  "STRIPE_WEBHOOK_SECRET_V2",
  process.env.STRIPE_WEBHOOK_SECRET_V2,
);
const meilisearchMasterKey = new sst.Secret(
  "MEILISEARCH_MASTER_KEY",
  process.env.MEILISEARCH_MASTER_KEY,
);
const meilisearchUrl = new sst.Secret("MEILISEARCH_URL", "https://edge.meilisearch.com");
const meilisearchSearchApiKey = new sst.Secret(
  "MEILISEARCH_SEARCH_API_KEY",
  process.env.MEILISEARCH_SEARCH_API_KEY,
);
const meilisearchSearchApiKeyUid = new sst.Secret(
  "MEILISEARCH_SEARCH_API_KEY_UID",
  process.env.MEILISEARCH_SEARCH_API_KEY_UID,
);

const { database } = await import("./database");
const zeroPostgresConnectionString = new sst.Secret(
  "ZERO_POSTGRES_CONNECTION_STRING",
  $interpolate`postgres://${database.username}:${database.password}@${database.host}:${database.port}/${database.database}`,
);
const zeroAdminPassword = new sst.Secret("ZERO_ADMIN_PASSWORD", process.env.ZERO_ADMIN_PASSWORD);

const axiomToken = new sst.Secret("AXIOM_TOKEN", process.env.AXIOM_TOKEN);

const retoolRpcResourceId = new sst.Secret(
  "RETOOL_RPC_RESOURCE_ID",
  process.env.RETOOL_RPC_RESOURCE_ID,
);
const retoolRpcToken = new sst.Secret("RETOOL_RPC_TOKEN", process.env.RETOOL_RPC_TOKEN);

export {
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
  zeroPostgresConnectionString,
  axiomToken,
  zeroAdminPassword,
  retoolRpcResourceId,
  retoolRpcToken,
};
