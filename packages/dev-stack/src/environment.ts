import type { PortSet, StackLease } from "#types";
import { join } from "node:path";
import { resolveUserHome } from "portless";
import { memoPort, previewPort, previewRoot, sharedOrigin, sharedPort } from "#identity";

const PRISMA_DANGEROUS_ACTION_CONSENT =
  "The repository owner authorised destructive Prisma operations against worktree-local dev-stack databases, which are disposable by design.";

const LOCAL_STORY_COLLAB_TICKET_SECRET = "local-story-collab-ticket-secret";

const LOCAL_STORY_COLLAB_SERVICE_SECRET = "local-story-collab-service-secret";

const portEnvironment = (prefix: string, ports: PortSet) => ({
  [`${prefix}_BACKEND_PORT`]: String(ports.backend),
  [`${prefix}_WORKER_PORT`]: String(ports.worker),
  [`${prefix}_DASHBOARD_PORT`]: String(ports.dashboard),
  [`${prefix}_MCP_PORT`]: String(ports.mcp),
  [`${prefix}_LANDING_PORT`]: String(ports.landing),
  [`${prefix}_MEMO_PORT`]: String(memoPort(ports)),
  [`${prefix}_MOBILE_PORT`]: String(ports.mobile),
  [`${prefix}_PREVIEW_PROXY_PORT`]: String(previewPort(ports)),
  [`${prefix}_SHARED_PORT`]: String(sharedPort(ports)),
  [`${prefix}_POSTGRES_PORT`]: String(ports.postgres),
  [`${prefix}_REDIS_PORT`]: String(ports.redis),
  [`${prefix}_MEILISEARCH_PORT`]: String(ports.meilisearch),
  [`${prefix}_ZERO_PORT`]: String(ports.zero),
  [`${prefix}_TOXIPROXY_PORT`]: String(ports.toxiproxy),
  [`${prefix}_JAEGER_PORT`]: String(ports.jaeger),
  [`${prefix}_OTLP_GRPC_PORT`]: String(ports.otlpGrpc),
  [`${prefix}_OTLP_HTTP_PORT`]: String(ports.otlpHttp),
});

const fakeSlackPort = (ports: PortSet) => ports.otlpHttp + 2;

const fakeDiscordPort = (ports: PortSet) => ports.otlpHttp + 1;

const SANDBOX_PREVIEW_ROOT = "previews.reintersect.com";
const SANDBOX_PREVIEW_HOST = /^[a-z0-9]+(?:-[a-z0-9]+)*\.previews\.reintersect\.com$/u;

const resolveSandboxPreviewUrl = (value: string | undefined) => {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.pathname !== "/") return undefined;
    return SANDBOX_PREVIEW_HOST.test(url.hostname) ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

const resolveSandboxPreviewEnvironment = (inherited: Record<string, string | undefined>) => {
  const dashboard = resolveSandboxPreviewUrl(inherited.STACK_PUBLIC_DASHBOARD_URL);
  const backend = resolveSandboxPreviewUrl(inherited.STACK_PUBLIC_BACKEND_URL);
  const zero = resolveSandboxPreviewUrl(inherited.STACK_PUBLIC_ZERO_URL);

  return dashboard && backend && zero ? { backend, dashboard, zero } : undefined;
};

export const createStackEnvironment = (
  lease: StackLease,
  inherited: Record<string, string | undefined>,
) => {
  const sandboxPreview = resolveSandboxPreviewEnvironment(inherited);
  const dashboardUrl = sandboxPreview?.dashboard ?? lease.urls.dashboard;
  const backendUrl = sandboxPreview?.backend ?? lease.urls.api;
  const browserBackendUrl = sandboxPreview ? `${dashboardUrl}/__api` : backendUrl;
  const zeroUrl = sandboxPreview
    ? `${dashboardUrl}/__zero`
    : `http://127.0.0.1:${lease.ports.dev.zero}`;
  const portlessCaEnvironment =
    sandboxPreview || inherited.NODE_EXTRA_CA_CERTS !== undefined
      ? {}
      : {
          NODE_EXTRA_CA_CERTS: join(
            inherited.PORTLESS_STATE_DIR ?? join(resolveUserHome({ env: inherited }), ".portless"),
            "ca.pem",
          ),
        };

  return {
    ...inherited,
    ...portlessCaEnvironment,
    STACK_ID: lease.slug,
    STACK_SLUG: lease.slug,
    STACK_SLOT: String(lease.slot),
    STACK_PROJECT_NAME: lease.projectName,
    STACK_E2E_PROJECT_NAME: lease.e2eProjectName,
    ...portEnvironment("STACK", lease.ports.dev),
    ...portEnvironment("STACK_E2E", lease.ports.e2e),
    STACK_DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.dev.postgres}/postgres`,
    STACK_REDIS_URL: `redis://127.0.0.1:${lease.ports.dev.redis}`,
    STACK_MEILISEARCH_URL: `http://127.0.0.1:${lease.ports.dev.meilisearch}`,
    STACK_ZERO_URL: zeroUrl,
    STACK_WORKER_URL: `http://127.0.0.1:${lease.ports.dev.worker}`,
    STACK_DASHBOARD_URL: dashboardUrl,
    STACK_BACKEND_URL: backendUrl,
    STACK_SHARED_URL: sharedOrigin(lease),
    STACK_PREVIEW_PROXY_ROOT: previewRoot(lease),
    STACK_PREVIEW_PROXY_PUBLIC_PORT: new URL(lease.urls.dashboard).port,
    PREVIEW_PROXY_AUTH_COOKIE_PREFIX: "reintersect-localdev",
    PREVIEW_PROXY_ROOT: previewRoot(lease),
    PREVIEW_PROXY_PUBLIC_PORT: new URL(lease.urls.dashboard).port,
    PREVIEW_PROXY_BACKEND_URL: `http://127.0.0.1:${lease.ports.dev.backend}`,
    PREVIEW_PROXY_DASHBOARD_URL: dashboardUrl,
    DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.dev.postgres}/postgres`,
    REDIS_URL: `redis://127.0.0.1:${lease.ports.dev.redis}`,
    MEILISEARCH_URL: `http://127.0.0.1:${lease.ports.dev.meilisearch}`,
    ZERO_CACHE_URL: `http://127.0.0.1:${lease.ports.dev.zero}`,
    WORKER_URL: `http://127.0.0.1:${lease.ports.dev.worker}`,
    DASHBOARD_URL: dashboardUrl,
    BACKEND_URL: backendUrl,
    STORY_COLLAB_INTERNAL_URL: `http://127.0.0.1:${lease.ports.dev.backend}`,
    STORY_COLLAB_SERVICE_SECRET:
      inherited.STORY_COLLAB_SERVICE_SECRET ?? LOCAL_STORY_COLLAB_SERVICE_SECRET,
    STORY_COLLAB_TICKET_SECRET:
      inherited.STORY_COLLAB_TICKET_SECRET ?? LOCAL_STORY_COLLAB_TICKET_SECRET,
    PORTLESS_PORT: "1355",
    PORTLESS_TLD: "local",
    PORTLESS_LAN: sandboxPreview ? "0" : "1",
    PORTLESS_SYNC_HOSTS: "0",
    __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: sandboxPreview
      ? `.${SANDBOX_PREVIEW_ROOT}`
      : `.${lease.slug}.reintersect.local`,
    ...(sandboxPreview
      ? {
          VITE_SANDBOX_PREVIEW: "true",
          VITE_STACK_BACKEND_URL: browserBackendUrl,
          VITE_STACK_DASHBOARD_URL: dashboardUrl,
          VITE_STACK_MEILISEARCH_URL: `${dashboardUrl}/__search`,
          VITE_STACK_ZERO_URL: zeroUrl,
        }
      : {}),
    AGENT_FIXTURE_MODELS: inherited.AGENT_FIXTURE_MODELS ?? "1",
    POSTHOG_AI_SOURCE: inherited.POSTHOG_AI_SOURCE ?? "local",
  };
};

export const createPrismaEnvironment = (
  lease: StackLease,
  inherited: Record<string, string | undefined>,
) => ({
  ...createStackEnvironment(lease, inherited),
  PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
    inherited.PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION ?? PRISMA_DANGEROUS_ACTION_CONSENT,
});

export const createE2eEnvironment = (
  lease: StackLease,
  inherited: Record<string, string | undefined>,
) => {
  const backendUrl = `http://127.0.0.1:${lease.ports.e2e.backend}`;
  const dashboardUrl = `http://127.0.0.1:${lease.ports.e2e.dashboard}`;
  const meilisearchUrl = `http://127.0.0.1:${lease.ports.e2e.meilisearch}`;
  const zeroUrl = `http://127.0.0.1:${lease.ports.e2e.zero}`;
  const fakeSlackUrl = `http://127.0.0.1:${fakeSlackPort(lease.ports.e2e)}`;
  const fakeDiscordUrl = `http://127.0.0.1:${fakeDiscordPort(lease.ports.e2e)}`;

  return {
    ...createStackEnvironment(lease, inherited),
    STACK_BACKEND_PORT: String(lease.ports.e2e.backend),
    STACK_WORKER_PORT: String(lease.ports.e2e.worker),
    STACK_DASHBOARD_PORT: String(lease.ports.e2e.dashboard),
    STACK_POSTGRES_PORT: String(lease.ports.e2e.postgres),
    STACK_REDIS_PORT: String(lease.ports.e2e.redis),
    STACK_MEILISEARCH_PORT: String(lease.ports.e2e.meilisearch),
    STACK_ZERO_PORT: String(lease.ports.e2e.zero),
    STACK_DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.e2e.postgres}/postgres?connection_limit=25&pool_timeout=20`,
    STACK_REDIS_URL: `redis://127.0.0.1:${lease.ports.e2e.redis}`,
    STACK_MEILISEARCH_URL: meilisearchUrl,
    STACK_ZERO_URL: zeroUrl,
    STACK_WORKER_URL: `http://127.0.0.1:${lease.ports.e2e.worker}`,
    STACK_DASHBOARD_URL: dashboardUrl,
    STACK_SHARED_URL: `http://127.0.0.1:${sharedPort(lease.ports.e2e)}`,
    STACK_BACKEND_URL: backendUrl,
    DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.e2e.postgres}/postgres?connection_limit=25&pool_timeout=20`,
    REDIS_URL: `redis://127.0.0.1:${lease.ports.e2e.redis}`,
    MEILISEARCH_URL: meilisearchUrl,
    ZERO_CACHE_URL: zeroUrl,
    WORKER_URL: `http://127.0.0.1:${lease.ports.e2e.worker}`,
    DASHBOARD_URL: dashboardUrl,
    BACKEND_URL: backendUrl,
    STORY_COLLAB_INTERNAL_URL: backendUrl,
    VITE_STACK_BACKEND_URL: backendUrl,
    VITE_STACK_DASHBOARD_URL: dashboardUrl,
    VITE_STACK_MEILISEARCH_URL: meilisearchUrl,
    VITE_STACK_ZERO_URL: zeroUrl,
    IN_PLAYWRIGHT: "true",
    VITE_PLAYWRIGHT: "true",
    AGENT_FIXTURE_MODELS: inherited.AGENT_FIXTURE_MODELS ?? "1",
    AGENT_MEMORY_PROCESSING_ENABLED: "false",
    DECISION_PROCESSING_ENABLED: "false",
    STORIES_JOBS: "false",
    SLACK_API_BASE_URL: fakeSlackUrl,
    SLACK_IMPORT_CLIENT_ID: "e2e-slack-client",
    SLACK_IMPORT_CLIENT_SECRET: "e2e-slack-secret",
    SLACK_IMPORT_REDIRECT_URI: `${backendUrl}/slack-import/oauth/callback`,
    SLACK_CONNECT_CLIENT_ID: "e2e-slack-connect-client",
    SLACK_CONNECT_CLIENT_SECRET: "e2e-slack-connect-secret",
    SLACK_CONNECT_SIGNING_SECRET: "e2e-slack-connect-signing-secret",
    SLACK_CONNECT_REDIRECT_URI: `${backendUrl}/connect/slack/oauth/callback`,
    AI_SLACK_GROUPING_NAMING_MODEL: "reintersect-e2e/slack-grouping-naming",
    AI_SLACK_GROUPING_ESCALATION_MODEL: "reintersect-e2e/slack-grouping-escalation",
    AI_SLACK_GROUPING_EMBEDDING_MODEL: "reintersect-e2e/slack-grouping-embedding",
    AI_SLACK_IMPORT_CLASSIFIER: "llm",
    AI_BASE_URL: `${fakeSlackUrl}/__openrouter/api/v1`,
    AI_KEY: "e2e-openrouter-key",
    TYPESAFE_BASE_URL: `${fakeSlackUrl}/__typesafe`,
    TYPESAFE_API_KEY: "e2e-typesafe-key",
    AI_STRUCTURING_ASSIGN_MODEL: "reintersect-e2e/assign",
    AI_STRUCTURING_TIER2_MODEL: "reintersect-e2e/assign-tier2",
    AI_STRUCTURING_TITLE_MODEL: "reintersect-e2e/title",
    AI_STRUCTURING_LINE_MODEL: "reintersect-e2e/line",
    AI_STRUCTURING_STATUS_MODEL: "reintersect-e2e/status",
    AI_STRUCTURING_SETTLED_MODEL: "reintersect-e2e/settled",
    AI_STRUCTURING_PROMISE_MODEL: "reintersect-e2e/promise",
    AI_STRUCTURING_PROMISE_CHECK_MODEL: "reintersect-e2e/promise_check",
    AI_STRUCTURING_REOPENS_MODEL: "reintersect-e2e/reopens",
    AI_STRUCTURING_SAME_TOPIC_MODEL: "reintersect-e2e/same_topic",
    AI_STRUCTURING_STATUS_PROPOSAL_MODEL: "reintersect-e2e/status_proposal",
    AI_STRUCTURING_CONSOLIDATE_MODEL: "reintersect-e2e/consolidate",
    AI_STRUCTURING_PLACEMENT_PRIMARY: "frontier",
    AI_STRUCTURING_PLACEMENT_SHADOW: "cascade",
    STRUCTURING_VISIBILITY: "visible",
    DISCORD_API_BASE_URL: `${fakeDiscordUrl}/api`,
    DISCORD_CDN_BASE_URL: `${fakeDiscordUrl}/cdn`,
    DISCORD_IMPORT_CLIENT_ID: "e2e-discord-client",
    DISCORD_IMPORT_CLIENT_SECRET: "e2e-discord-secret",
    DISCORD_IMPORT_BOT_TOKEN: "e2e-discord-bot-token",
    DISCORD_GATEWAY_URL: `ws://127.0.0.1:${fakeDiscordPort(lease.ports.e2e)}/gateway`,
    DISCORD_CONNECT_CLIENT_ID: "900000000000000001",
    DISCORD_CONNECT_CLIENT_SECRET: "emulated-discord-connect-client-secret",
    DISCORD_CONNECT_BOT_TOKEN: "emulated-discord-connect-bot-token",
    DISCORD_CONNECT_PUBLIC_KEY: "8f41dae06e9933f3961ec2116f958c91d13f76890910ecce5eb4717108c0099b",
    PLAYWRIGHT_HTML_OPEN: inherited.PLAYWRIGHT_HTML_OPEN ?? "never",
  };
};

export const createE2ePrismaEnvironment = (
  lease: StackLease,
  inherited: Record<string, string | undefined>,
) => ({
  ...createE2eEnvironment(lease, inherited),
  PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
    inherited.PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION ?? PRISMA_DANGEROUS_ACTION_CONSENT,
});
