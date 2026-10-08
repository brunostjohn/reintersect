import { HttpApi, HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { NodeContext, NodeHttpServer } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  Integrations,
  RedisClientService,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { IntegrationApi } from "#api";
import { BetterAuth } from "#services/index";
import { IntegrationApiLive } from "./integrationsCallback";
import { rememberMobileIntegration } from "./mobileIntegrationState";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");
  return { BetterAuth: Context.GenericTag("IntegrationCallbackTestBetterAuth") };
});

const CALLBACK = "http://localhost/integrations/linear/callback";
const COOKIE =
  "reintersect-localdev.session_token=session-a; reintersect-staging.session_token=session-a; reintersect.session_token=session-a";

interface Identity {
  readonly userId: string;
  readonly orgId: string;
}

const makeClient = () => {
  const states = new Map<string, string>();
  const sessions = new Map<string, Identity>([["session-a", { userId: "user-a", orgId: "org-a" }]]);
  const roles = new Map<string, string>([["user-a", "admin"]]);
  const workspaceStates = new Set<string>();
  const rejectedWorkspace = { value: false };
  const completed: string[] = [];
  const ttl: number[] = [];

  const identityFor = (cookie: string) => {
    const token = cookie.match(/session_token=([^;]+)/)?.[1];
    const identity = token ? sessions.get(token) : undefined;
    return identity
      ? {
          session: { userId: identity.userId, activeOrganizationId: identity.orgId },
          user: { id: identity.userId, email: `${identity.userId}@example.com` },
        }
      : { session: null, user: null };
  };

  const redis = Layer.succeed(RedisClientService, {
    set: (key: string, value: object, options: { expire: Duration.Duration }) =>
      Effect.sync(() => {
        states.set(key, JSON.stringify(value));
        ttl.push(Duration.toMillis(options.expire));
        return true;
      }),
    getAndDelete: (key: string) =>
      Effect.sync(() => {
        const value = states.get(key) ?? null;
        states.delete(key);
        return value;
      }),
  } as never);
  const auth = Layer.succeed(BetterAuth, {
    session: {
      get: () =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          return identityFor(request.headers.cookie ?? "");
        }),
      getForCookie: (cookie: string) => Effect.sync(() => identityFor(cookie)),
    },
  } as never);
  const db = Layer.succeed(PrismaService, {
    member: {
      findFirst: ({ where }: { where: { userId: string; organizationId: string; id?: string } }) =>
        Effect.sync(() => {
          const role = roles.get(where.userId);
          if (!role || where.organizationId !== "org-a") return null;
          const id = `member-${where.userId}`;
          if (where.id && where.id !== id) return null;
          return { id, role, userId: where.userId, organizationId: where.organizationId };
        }),
    },
  } as never);
  const analytics = Layer.succeed(AnalyticsService, {
    forSubject: () => ({ capture: () => Effect.void }),
  } as never);
  const integrations = Layer.succeed(Integrations, {
    complete: ({ memberId }: { memberId: string }) =>
      Effect.sync(() => {
        completed.push(memberId);
        return { returnTo: null };
      }),
  } as never);
  const workspaceIntegrations = Layer.succeed(WorkspaceIntegrations, {
    findSetup: (state: string) =>
      Effect.succeed(
        workspaceStates.has(state)
          ? Option.some({
              orgId: "org-a",
              memberId: "member-user-a",
              provider: "Linear",
              returnTo: null,
            })
          : Option.none(),
      ),
    complete: () =>
      rejectedWorkspace.value
        ? Effect.fail({
            _tag: "IntegrationProviderError",
            cause: { _tag: "IntegrationProviderRejectedGrantCause" },
          })
        : Effect.succeed({ returnTo: null }),
  } as never);
  const services = Layer.mergeAll(redis, auth, db, analytics, integrations, workspaceIntegrations);
  const api = HttpApi.make("Api").add(IntegrationApi);
  const { handler, dispose } = HttpApiBuilder.toWebHandler(
    Layer.mergeAll(
      HttpApiBuilder.api(api).pipe(
        Layer.provide(IntegrationApiLive),
        Layer.provide(Layer.mergeAll(services, NodeContext.layer)),
      ) as Layer.Layer<HttpApi.Api>,
      NodeHttpServer.layerContext,
    ),
  );

  const remember = (state: string, scope: "member" | "workspace" = "member") =>
    Effect.runPromise(
      rememberMobileIntegration({
        authorizeUrl: `https://provider.example/authorize?state=${state}`,
        provider: "Linear",
        scope,
        memberId: "member-user-a",
        orgId: "org-a",
        userId: "user-a",
      }).pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(
            new Request(CALLBACK, {
              headers: { cookie: COOKIE, "x-reintersect-product": "mobile" },
            }),
          ),
        ),
        Effect.provide(services),
      ),
    );

  const callback = (state: string, cookie?: string) =>
    handler(
      new Request(`${CALLBACK}?code=grant&state=${state}`, {
        headers: cookie ? { cookie } : undefined,
      }),
    );

  return {
    states,
    sessions,
    roles,
    workspaceStates,
    rejectedWorkspace,
    completed,
    ttl,
    remember,
    callback,
    dispose,
  };
};

describe("registered integration OAuth callback", () => {
  it("completes the initiating mobile session once and returns to the native app", async () => {
    const client = makeClient();
    try {
      await client.remember("state-a");
      expect(client.ttl).toEqual([600_000]);
      expect(JSON.parse([...client.states.values()][0] ?? "{}").sessionCookie).not.toContain(";");
      const result = await client.callback("state-a");
      expect(result.status).toBe(302);
      expect(result.headers.get("location")).toBe(
        "com.reintersect.mobile:///settings/agents/connectors",
      );
      expect(client.completed).toEqual(["member-user-a"]);
      expect((await client.callback("state-a")).status).toBe(401);
      expect(client.completed).toHaveLength(1);
    } finally {
      await client.dispose();
    }
  });

  it("returns a verified workspace failure to native settings with its safe reason", async () => {
    const client = makeClient();
    try {
      await client.remember("rejected", "workspace");
      client.workspaceStates.add("rejected");
      client.rejectedWorkspace.value = true;
      const result = await client.callback("rejected");
      expect(result.status).toBe(302);
      expect(result.headers.get("location")).toBe(
        "com.reintersect.mobile:///settings/integrations/linear?reason=integration-rejected",
      );
    } finally {
      await client.dispose();
    }
  });

  it("does not reinterpret an expired workspace setup as a personal authorization", async () => {
    const client = makeClient();
    try {
      await client.remember("workspace-expired", "workspace");
      const result = await client.callback("workspace-expired");
      expect(result.status).toBe(302);
      expect(result.headers.get("location")).toBe(
        "com.reintersect.mobile:///settings/integrations/linear?reason=integration-session-expired",
      );
      expect(client.completed).toHaveLength(0);
    } finally {
      await client.dispose();
    }
  });

  it("rejects forged, expired, revoked, cross-account and role-changed mobile state", async () => {
    const client = makeClient();
    try {
      expect((await client.callback("forged")).status).toBe(401);
      await client.remember("expired");
      client.states.clear();
      expect((await client.callback("expired")).status).toBe(401);

      await client.remember("revoked");
      client.sessions.clear();
      expect((await client.callback("revoked")).status).toBe(401);

      client.sessions.set("session-a", { userId: "user-a", orgId: "org-a" });
      await client.remember("cross-account");
      client.sessions.set("session-a", { userId: "user-b", orgId: "org-a" });
      expect((await client.callback("cross-account")).status).toBe(401);

      client.sessions.set("session-a", { userId: "user-a", orgId: "org-a" });
      await client.remember("role-changed", "workspace");
      client.workspaceStates.add("role-changed");
      client.roles.set("user-a", "member");
      expect((await client.callback("role-changed")).status).toBe(401);
      expect(client.completed).toHaveLength(0);
    } finally {
      await client.dispose();
    }
  });

  it("keeps the existing authenticated web callback on a dashboard URL", async () => {
    const client = makeClient();
    try {
      const result = await client.callback("web-state", COOKIE);
      expect(result.status).toBe(302);
      expect(result.headers.get("location")).toContain("/settings/agents/connectors");
      expect(result.headers.get("location")).not.toContain("com.reintersect.mobile");
      expect(client.completed).toEqual(["member-user-a"]);
    } finally {
      await client.dispose();
    }
  });
});
