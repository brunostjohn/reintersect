import { join } from "node:path";
import { Effect, Exit, Schema } from "effect";
import { resolveUserHome } from "portless";
import { describe, expect, it } from "vitest";
import {
  createE2eEnvironment,
  createPrismaEnvironment,
  createStackEnvironment,
} from "#environment";
import { createStackLease, sharedPort } from "#identity";
import { stackEndpoints, stackLogSummary, stackSummary } from "#output";
import { StackLease } from "#types";

const lease = createStackLease({
  createdAt: 1,
  ownerPid: 100,
  slot: 2,
  worktreePath: "/tmp/rei-environment-test",
});

describe("stack environment", () => {
  it("overrides shared endpoints with stack-local values", () => {
    const environment = createStackEnvironment(lease, {
      DATABASE_URL: "postgresql://shared",
      REDIS_URL: "redis://shared",
    });

    expect(environment.DATABASE_URL).toContain(":20210/postgres");
    expect(environment.REDIS_URL).toBe("redis://127.0.0.1:20211");
    expect(environment.DASHBOARD_URL).toBe(lease.urls.dashboard);
    expect(environment.BACKEND_URL).toBe(lease.urls.api);
    expect(environment.PREVIEW_PROXY_AUTH_COOKIE_PREFIX).toBe("reintersect-localdev");
    expect(environment.PORTLESS_LAN).toBe("1");
    expect(environment.PORTLESS_TLD).toBe("local");
    expect(environment.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS).toBe(
      `.${lease.slug}.reintersect.local`,
    );
    expect(environment).not.toHaveProperty("VITE_STACK_BACKEND_URL");
  });

  it("publishes the share app's Portless origin for the apps to derive from", () => {
    const environment = createStackEnvironment(lease, {});

    expect(environment).toHaveProperty("STACK_SHARED_PORT", "20209");
    expect(environment).toHaveProperty("STACK_E2E_SHARED_PORT", "20259");
    expect(environment.STACK_SHARED_URL).toBe(
      `https://shared.${lease.slug}.reintersect.local:1355`,
    );
  });

  it("gates sandbox previews to exact public hosts and same-origin service proxies", () => {
    const dashboard = "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com";
    const backend = "https://20200-backend-reintersect-abcdef.previews.reintersect.com";
    const environment = createStackEnvironment(lease, {
      STACK_PUBLIC_BACKEND_URL: backend,
      STACK_PUBLIC_DASHBOARD_URL: dashboard,
      STACK_PUBLIC_ZERO_URL: "https://20213-zero-reintersect-abcdef.previews.reintersect.com",
    });

    expect(environment.DASHBOARD_URL).toBe(dashboard);
    expect(environment.BACKEND_URL).toBe(backend);
    expect(environment.STACK_BACKEND_URL).toBe(backend);
    expect(environment.STACK_ZERO_URL).toBe(`${dashboard}/__zero`);
    expect(environment.ZERO_CACHE_URL).toBe("http://127.0.0.1:20213");
    expect(environment.PORTLESS_LAN).toBe("0");
    expect(environment.NODE_EXTRA_CA_CERTS).toBeUndefined();
    expect(environment.VITE_SANDBOX_PREVIEW).toBe("true");
    expect(environment.VITE_STACK_BACKEND_URL).toBe(`${dashboard}/__api`);
    expect(environment.VITE_STACK_DASHBOARD_URL).toBe(dashboard);
    expect(environment.VITE_STACK_MEILISEARCH_URL).toBe(`${dashboard}/__search`);
    expect(environment.VITE_STACK_ZERO_URL).toBe(`${dashboard}/__zero`);
    expect(environment.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS).toBe(".previews.reintersect.com");
  });

  it("trusts the Portless CA for local HTTPS while preserving explicit CA configuration", () => {
    const defaultLocal = createStackEnvironment(lease, {});
    const local = createStackEnvironment(lease, { PORTLESS_STATE_DIR: "/tmp/portless-state" });
    const explicit = createStackEnvironment(lease, {
      PORTLESS_STATE_DIR: "/tmp/portless-state",
      NODE_EXTRA_CA_CERTS: "/custom/ca.pem",
    });
    const sandbox = createStackEnvironment(lease, {
      NODE_EXTRA_CA_CERTS: "/custom/ca.pem",
      STACK_PUBLIC_BACKEND_URL: "https://20200-backend-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_DASHBOARD_URL:
        "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_ZERO_URL: "https://20213-zero-reintersect-abcdef.previews.reintersect.com",
    });

    expect(defaultLocal.NODE_EXTRA_CA_CERTS).toBe(
      join(resolveUserHome({ env: {} }), ".portless", "ca.pem"),
    );
    expect(local.NODE_EXTRA_CA_CERTS).toBe("/tmp/portless-state/ca.pem");
    expect(explicit.NODE_EXTRA_CA_CERTS).toBe("/custom/ca.pem");
    expect(sandbox.NODE_EXTRA_CA_CERTS).toBe("/custom/ca.pem");
  });

  it.each([
    {
      STACK_PUBLIC_BACKEND_URL: "https://20200-backend-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_DASHBOARD_URL:
        "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com",
    },
    {
      STACK_PUBLIC_BACKEND_URL: "https://20200-backend-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_DASHBOARD_URL:
        "https://20202-dashboard-reintersect-abcdef.previews.reintersect.com.attacker.example",
      STACK_PUBLIC_ZERO_URL: "https://20213-zero-reintersect-abcdef.previews.reintersect.com",
    },
    {
      STACK_PUBLIC_BACKEND_URL: "https://20200-backend-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_DASHBOARD_URL:
        "http://20202-dashboard-reintersect-abcdef.previews.reintersect.com",
      STACK_PUBLIC_ZERO_URL: "https://20213-zero-reintersect-abcdef.previews.reintersect.com",
    },
  ])("keeps local defaults for incomplete or unapproved public previews", (inherited) => {
    const environment = createStackEnvironment(lease, inherited);

    expect(environment.DASHBOARD_URL).toBe(lease.urls.dashboard);
    expect(environment.BACKEND_URL).toBe(lease.urls.api);
    expect(environment).not.toHaveProperty("VITE_STACK_BACKEND_URL");
  });

  it("adds Prisma's consent only to isolated database commands", () => {
    const environment = createPrismaEnvironment(lease, {});

    expect(environment.DATABASE_URL).toContain(":20210/postgres");
    expect(environment.PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION).toBe(
      "The repository owner authorised destructive Prisma operations against worktree-local dev-stack databases, which are disposable by design.",
    );
    expect(createStackEnvironment(lease, {})).not.toHaveProperty(
      "PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION",
    );
  });

  it("maps Playwright to the independent E2E subnamespace", () => {
    const environment = createE2eEnvironment(lease, {});

    expect(environment.STACK_BACKEND_PORT).toBe("20250");
    expect(environment.DATABASE_URL).toContain(":20260/postgres");
    expect(environment.STACK_DATABASE_URL).toBe(environment.DATABASE_URL);
    expect(environment.REDIS_URL).toBe("redis://127.0.0.1:20261");
    expect(environment.STACK_REDIS_URL).toBe(environment.REDIS_URL);
    expect(environment.DASHBOARD_URL).toBe("http://127.0.0.1:20252");
    expect(environment.STACK_BACKEND_URL).toBe(environment.BACKEND_URL);
    expect(environment.ZERO_CACHE_URL).toBe("http://127.0.0.1:20263");
    expect(environment.VITE_STACK_BACKEND_URL).toBe("http://127.0.0.1:20250");
    expect(environment.VITE_STACK_DASHBOARD_URL).toBe("http://127.0.0.1:20252");
    expect(environment.VITE_STACK_MEILISEARCH_URL).toBe("http://127.0.0.1:20262");
    expect(environment.VITE_STACK_ZERO_URL).toBe("http://127.0.0.1:20263");
  });

  it("pins Playwright to fixture models and refuses inherited model-billing switches", () => {
    const environment = createE2eEnvironment(lease, {
      AGENT_MEMORY_PROCESSING_ENABLED: "true",
      DECISION_PROCESSING_ENABLED: "true",
      STORIES_JOBS: "true",
    });

    expect(environment.IN_PLAYWRIGHT).toBe("true");
    expect(environment.AGENT_FIXTURE_MODELS).toBe("1");
    expect(environment.AGENT_MEMORY_PROCESSING_ENABLED).toBe("false");
    expect(environment.DECISION_PROCESSING_ENABLED).toBe("false");
    expect(environment.STORIES_JOBS).toBe("false");
  });

  it("gives the share app, fake Slack and fake Discord their own e2e ports", () => {
    const environment = createE2eEnvironment(lease, {});
    const ports = [
      new URL(environment.STACK_SHARED_URL ?? "").port,
      new URL(environment.SLACK_API_BASE_URL ?? "").port,
      new URL(environment.DISCORD_API_BASE_URL ?? "").port,
    ];

    expect(new Set(ports).size).toBe(ports.length);
  });

  it("routes Slack circle grouping to the fake OpenRouter models", () => {
    const environment = createE2eEnvironment(lease, {
      AI_SLACK_IMPORT_CLASSIFIER: "jev",
      AI_SLACK_GROUPING_NAMING_MODEL: "google/gemini-3.5-flash",
    });

    expect(environment.AI_BASE_URL).toBe(`${environment.SLACK_API_BASE_URL}/__openrouter/api/v1`);
    expect(environment.AI_SLACK_GROUPING_NAMING_MODEL).toBe(
      "reintersect-e2e/slack-grouping-naming",
    );
    expect(environment.AI_SLACK_GROUPING_ESCALATION_MODEL).toBe(
      "reintersect-e2e/slack-grouping-escalation",
    );
    expect(environment.AI_SLACK_GROUPING_EMBEDDING_MODEL).toBe(
      "reintersect-e2e/slack-grouping-embedding",
    );
    expect(environment.AI_SLACK_IMPORT_CLASSIFIER).toBe("llm");
    expect(environment).not.toHaveProperty("AI_SLACK_CIRCLE_PROPOSAL_MODEL");
  });

  it("keeps every chat model call on the fake servers, whatever the shell inherited", () => {
    const environment = createE2eEnvironment(lease, {
      AI_KEY: "live-openrouter-key",
      TYPESAFE_API_KEY: "live-typesafe-key",
      TYPESAFE_BASE_URL: "https://api.typesafe.ai",
      AI_STRUCTURING_ASSIGN_MODEL: "openai/gpt-6.1-sol",
      AI_STRUCTURING_PLACEMENT_PRIMARY: "cascade",
      STRUCTURING_VISIBILITY: "shadow",
    });

    expect(environment.AI_KEY).toBe("e2e-openrouter-key");
    expect(environment.TYPESAFE_API_KEY).toBe("e2e-typesafe-key");
    expect(environment.TYPESAFE_BASE_URL).toBe(`${environment.SLACK_API_BASE_URL}/__typesafe`);
    expect(environment.AI_STRUCTURING_ASSIGN_MODEL).toBe("reintersect-e2e/assign");
    expect(environment.AI_STRUCTURING_TIER2_MODEL).toBe("reintersect-e2e/assign-tier2");
    expect(environment.AI_STRUCTURING_PROMISE_CHECK_MODEL).toBe("reintersect-e2e/promise_check");
    expect(environment.AI_STRUCTURING_PLACEMENT_PRIMARY).toBe("frontier");
    expect(environment.STRUCTURING_VISIBILITY).toBe("visible");
  });

  it("gives the E2E backend and worker the E2E share app's origin", () => {
    const environment = createE2eEnvironment(lease, {
      STACK_SHARED_URL: "https://shared.inherited.reintersect.local:1355",
    });

    expect(environment.STACK_SHARED_URL).toBe(`http://127.0.0.1:${sharedPort(lease.ports.e2e)}`);
    expect(environment.STACK_SHARED_URL).not.toBe(
      createStackEnvironment(lease, {}).STACK_SHARED_URL,
    );
  });

  it("points the worker's story collab calls at the stack's own backend", () => {
    const stack = createStackEnvironment(lease, {
      STORY_COLLAB_INTERNAL_URL: "https://backend.shared.example",
    });
    const e2e = createE2eEnvironment(lease, {});

    expect(stack.STORY_COLLAB_INTERNAL_URL).toBe(`http://127.0.0.1:${lease.ports.dev.backend}`);
    expect(e2e.STORY_COLLAB_INTERNAL_URL).toBe(`http://127.0.0.1:${lease.ports.e2e.backend}`);
    expect(stack.STORY_COLLAB_TICKET_SECRET).toBe("local-story-collab-ticket-secret");
    expect(e2e.STORY_COLLAB_SERVICE_SECRET).toBe("local-story-collab-service-secret");
    expect(
      createStackEnvironment(lease, { STORY_COLLAB_SERVICE_SECRET: "inherited-secret" })
        .STORY_COLLAB_SERVICE_SECRET,
    ).toBe("inherited-secret");
  });

  it("points Discord Connect at the fake Discord's REST, gateway and interaction key", () => {
    const environment = createE2eEnvironment(lease, {
      DISCORD_CONNECT_BOT_TOKEN: "inherited-bot-token",
      DISCORD_GATEWAY_URL: "wss://gateway.discord.gg",
    });
    const fakeDiscord = new URL(environment.DISCORD_API_BASE_URL);

    expect(environment.DISCORD_GATEWAY_URL).toBe(`ws://${fakeDiscord.host}/gateway`);
    expect(environment.DISCORD_CONNECT_BOT_TOKEN).toBe("emulated-discord-connect-bot-token");
    expect(environment.DISCORD_CONNECT_CLIENT_ID).toBe("900000000000000001");
    expect(environment.DISCORD_CONNECT_PUBLIC_KEY).toMatch(/^[0-9a-f]{64}$/u);
  });

  it("keeps the JSON status contract stable and secret-free", () => {
    const summary = stackSummary(lease);

    expect(Object.keys(summary)).toStrictEqual([
      "status",
      "worktreePath",
      "slug",
      "slot",
      "projectName",
      "e2eProjectName",
      "urls",
      "endpoints",
      "ports",
      "runtime",
    ]);
    expect(JSON.stringify(summary)).not.toContain("secret");
    expect(JSON.stringify(summary)).not.toContain("postgresql://");
    expect(summary.runtime).toStrictEqual({ profiles: [], status: "prepared" });
  });

  it("reports sorted runtime profiles without private ownership state", () => {
    const summary = stackSummary({
      ...lease,
      lifecycle: {
        _tag: "TmuxRunning",
        cwd: lease.worktreePath,
        ownershipToken: "private-owner",
        paneId: "%8",
        pid: 123,
        profiles: ["observability", "landing"],
        sessionId: "$5",
        sessionName: lease.projectName,
        tokenPath: "/private/token",
        windowName: "dev",
      },
    });

    expect(summary.runtime).toStrictEqual({
      mode: "tmux",
      paneState: "running",
      profiles: ["landing", "observability"],
      sessionName: lease.projectName,
      status: "developing",
      windowName: "dev",
    });
    expect(JSON.stringify(summary.runtime)).not.toContain("private-owner");
    expect(JSON.stringify(summary.runtime)).not.toContain("/private/token");
    expect(JSON.stringify(summary.runtime)).not.toContain("123");
  });

  it("returns fixed browser and local URL keys with disabled profiles as null", () => {
    expect(stackEndpoints(lease)).toStrictEqual({
      browser: { ...lease.urls, shared: `https://shared.${lease.slug}.reintersect.local:1355` },
      local: {
        backend: "http://127.0.0.1:20200",
        dashboard: "http://127.0.0.1:20202",
        jaeger: null,
        landing: null,
        meilisearch: "http://127.0.0.1:20212",
        memo: null,
        mobile: null,
        postgres: "127.0.0.1:20210",
        previews: null,
        redis: "redis://127.0.0.1:20211",
        shared: "http://127.0.0.1:20209",
        toxiproxy: "http://127.0.0.1:20214",
        worker: "http://127.0.0.1:20201",
        zero: "http://127.0.0.1:20213",
      },
    });
  });

  it("derives the share app from a lease stored before it existed", () => {
    const stored = Effect.runSync(
      Schema.decodeUnknown(StackLease)(JSON.parse(JSON.stringify(lease)), {
        onExcessProperty: "error",
      }),
    );

    expect(stored).not.toHaveProperty("ports.dev.shared");
    expect(stored).not.toHaveProperty("urls.shared");
    expect(stackEndpoints(stored).local.shared).toBe("http://127.0.0.1:20209");
    expect(stackEndpoints(stored).browser.shared).toBe(
      `https://shared.${lease.slug}.reintersect.local:1355`,
    );
  });

  it("rejects partial and legacy supervisor registry shapes", () => {
    const partialRuntime = Effect.runSyncExit(
      Schema.decodeUnknown(StackLease)(
        {
          ...lease,
          lifecycle: {
            _tag: "TmuxRunning",
            ownershipToken: "owner",
            paneId: "%1",
            profiles: [],
            sessionId: "$1",
            sessionName: lease.projectName,
            windowName: "dev",
          },
        },
        { onExcessProperty: "error" },
      ),
    );
    const legacyRuntime = Effect.runSyncExit(
      Schema.decodeUnknown(StackLease)(
        { ...lease, supervisorPid: 123 },
        { onExcessProperty: "error" },
      ),
    );

    expect(Exit.isFailure(partialRuntime)).toBe(true);
    expect(Exit.isFailure(legacyRuntime)).toBe(true);
  });

  it("omits container content from machine-readable log metadata", () => {
    const logs = stackLogSummary(
      lease,
      "Authorization: Bearer TOPSECRET\nredis://default:PASSWORD@host\nCookie: session=COOKIESECRET",
    );

    expect(logs).toStrictEqual({ lineCount: 3, slug: lease.slug });
    expect(JSON.stringify(logs)).not.toContain("TOPSECRET");
    expect(JSON.stringify(logs)).not.toContain("PASSWORD");
    expect(JSON.stringify(logs)).not.toContain("COOKIESECRET");
  });
});
