import type { PortSet, StackLease } from "#types";
import { memoPort, previewPort, previewRoot } from "#identity";

const PRISMA_DANGEROUS_ACTION_CONSENT =
  "The repository owner authorised destructive Prisma operations against worktree-local dev-stack databases, which are disposable by design.";

const portEnvironment = (prefix: string, ports: PortSet) => ({
  [`${prefix}_BACKEND_PORT`]: String(ports.backend),
  [`${prefix}_WORKER_PORT`]: String(ports.worker),
  [`${prefix}_DASHBOARD_PORT`]: String(ports.dashboard),
  [`${prefix}_MCP_PORT`]: String(ports.mcp),
  [`${prefix}_CONNECT_PORT`]: String(ports.connect),
  [`${prefix}_LANDING_PORT`]: String(ports.landing),
  [`${prefix}_MEMO_PORT`]: String(memoPort(ports)),
  [`${prefix}_MOBILE_PORT`]: String(ports.mobile),
  [`${prefix}_PREVIEW_PROXY_PORT`]: String(previewPort(ports)),
  [`${prefix}_POSTGRES_PORT`]: String(ports.postgres),
  [`${prefix}_REDIS_PORT`]: String(ports.redis),
  [`${prefix}_MEILISEARCH_PORT`]: String(ports.meilisearch),
  [`${prefix}_ZERO_PORT`]: String(ports.zero),
  [`${prefix}_TOXIPROXY_PORT`]: String(ports.toxiproxy),
  [`${prefix}_JAEGER_PORT`]: String(ports.jaeger),
  [`${prefix}_OTLP_GRPC_PORT`]: String(ports.otlpGrpc),
  [`${prefix}_OTLP_HTTP_PORT`]: String(ports.otlpHttp),
});

export const createStackEnvironment = (
  lease: StackLease,
  inherited: Record<string, string | undefined>,
) => ({
  ...inherited,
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
  STACK_ZERO_URL: `http://127.0.0.1:${lease.ports.dev.zero}`,
  STACK_WORKER_URL: `http://127.0.0.1:${lease.ports.dev.worker}`,
  STACK_DASHBOARD_URL: lease.urls.dashboard,
  STACK_BACKEND_URL: lease.urls.api,
  STACK_PREVIEW_PROXY_ROOT: previewRoot(lease),
  STACK_PREVIEW_PROXY_PUBLIC_PORT: new URL(lease.urls.dashboard).port,
  PREVIEW_PROXY_ROOT: previewRoot(lease),
  PREVIEW_PROXY_PUBLIC_PORT: new URL(lease.urls.dashboard).port,
  PREVIEW_PROXY_BACKEND_URL: `http://127.0.0.1:${lease.ports.dev.backend}`,
  PREVIEW_PROXY_DASHBOARD_URL: lease.urls.dashboard,
  DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.dev.postgres}/postgres`,
  REDIS_URL: `redis://127.0.0.1:${lease.ports.dev.redis}`,
  MEILISEARCH_URL: `http://127.0.0.1:${lease.ports.dev.meilisearch}`,
  ZERO_CACHE_URL: `http://127.0.0.1:${lease.ports.dev.zero}`,
  WORKER_URL: `http://127.0.0.1:${lease.ports.dev.worker}`,
  DASHBOARD_URL: lease.urls.dashboard,
  BACKEND_URL: lease.urls.api,
  PORTLESS_PORT: "1355",
  PORTLESS_TLD: "local",
  PORTLESS_LAN: "1",
  PORTLESS_SYNC_HOSTS: "0",
  __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: `.${lease.slug}.reintersect.local`,
  AGENT_FIXTURE_MODELS: inherited.AGENT_FIXTURE_MODELS ?? "1",
  POSTHOG_AI_SOURCE: inherited.POSTHOG_AI_SOURCE ?? "local",
});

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
    STACK_BACKEND_URL: backendUrl,
    DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${lease.ports.e2e.postgres}/postgres?connection_limit=25&pool_timeout=20`,
    REDIS_URL: `redis://127.0.0.1:${lease.ports.e2e.redis}`,
    MEILISEARCH_URL: meilisearchUrl,
    ZERO_CACHE_URL: zeroUrl,
    WORKER_URL: `http://127.0.0.1:${lease.ports.e2e.worker}`,
    DASHBOARD_URL: dashboardUrl,
    BACKEND_URL: backendUrl,
    VITE_STACK_BACKEND_URL: backendUrl,
    VITE_STACK_DASHBOARD_URL: dashboardUrl,
    VITE_STACK_MEILISEARCH_URL: meilisearchUrl,
    VITE_STACK_ZERO_URL: zeroUrl,
    IN_PLAYWRIGHT: "true",
    VITE_PLAYWRIGHT: "true",
    AGENT_FIXTURE_MODELS: inherited.AGENT_FIXTURE_MODELS ?? "1",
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
