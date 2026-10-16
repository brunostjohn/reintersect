import type { InstallSession } from "#app/handlerClient";
import type { AppSpec } from "#app/specTypes";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  createReintersectApp,
  defineMessageAction,
  defineRoute,
  manifestOf,
  secret,
} from "@reintersect/sdk/app";
import { ConfigProvider, Effect } from "effect";
import {
  HandlerClients,
  makeEffectHandlerClient,
  respondWithSession,
  updateWithSession,
} from "#app/handlerClient";
import { installHeaders } from "#app/installSession";
import { type InstallTokens, makeInstallTokens } from "#app/installTokens";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { appRootOf } from "#app/paths";
import { serveRequest } from "#app/serve";
import { signDelivery } from "#app/webhookSignature";
import { envelope, SIGNING_SECRET } from "./deliveryApp";
import { messageActionRunData } from "./invocationData";

const ENV = { REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET, GITHUB_SECRET: "gh" };

const githubHook = defineRoute({
  method: "POST",
  path: "/webhooks/:provider",
  env: { GITHUB_SECRET: secret() },
  handler: async ({ env, params, request, waitUntil }) => {
    waitUntil(Promise.resolve("later"));
    return Response.json({
      provider: params.provider,
      body: await request.text(),
      secretLength: env.GITHUB_SECRET.reveal().length,
    });
  },
});

const routes = [
  githubHook,
  defineRoute({
    method: "GET",
    path: "/webhooks/github",
    handler: () => Response.json({ literal: true }),
  }),
  defineRoute({
    method: "GET",
    path: "/files/*",
    handler: ({ params }) => Response.json({ rest: params.rest }),
  }),
  defineRoute({ method: "GET", path: "/", handler: () => new Response("home") }),
  defineRoute({
    method: "GET",
    path: "/broken",
    handler: () => {
      throw new Error("database password is hunter2");
    },
  }),
  defineRoute({
    method: "GET",
    path: "/not-a-response",
    handler: () => "nope" as unknown as Response,
  }),
] as const;

const hostedApp = createReintersectApp({ name: "Hooks", env: { GITHUB_SECRET: secret() } })
  .addRoute(routes[0])
  .addRoute(routes[1])
  .addRoute(routes[2])
  .addRoute(routes[3])
  .addRoute(routes[4])
  .addRoute(routes[5])
  .addMessageAction(
    defineMessageAction("ping", { label: "Ping" }, async () => ({ notice: "pong" })),
  );

const selfHostedApp = createReintersectApp({
  name: "Self hooks",
  hosting: "self",
  endpoint: "https://example.com/api/reintersect",
  env: { GITHUB_SECRET: secret() },
}).addRoute(githubHook);

const call = (path: string, init: RequestInit = {}) =>
  hostedApp.fetch(new Request(`https://hooks.reintersect.app${path}`, init), ENV);

const json = async (response: Response) => ({
  status: response.status,
  body: (await response.json()) as unknown,
});

const signedPing = async (path: string, headers: Record<string, string> = {}) => {
  const body = JSON.stringify(
    envelope("messageAction.run", messageActionRunData("ping", "hi"), undefined),
  );
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await Effect.runPromise(
    signDelivery({ secret: SIGNING_SECRET, webhookId: `msg_${path}`, timestamp, body }),
  );

  return call(path, {
    method: "POST",
    body,
    headers: {
      "webhook-id": `msg_${path}`,
      "webhook-timestamp": String(timestamp),
      "webhook-signature": signature,
      ...headers,
    },
  });
};

describe("app routes", () => {
  it("serves routes with typed params, env and waitUntil", async () => {
    const response = await call("/webhooks/linear", { method: "POST", body: "payload" });

    expect(await json(response)).toEqual({
      status: 200,
      body: { provider: "linear", body: "payload", secretLength: 2 },
    });
  });

  it("prefers literal segments, captures rest paths and serves the app root", async () => {
    expect(await json(await call("/webhooks/github"))).toEqual({
      status: 200,
      body: { literal: true },
    });
    expect(await json(await call("/files/a/b%20c.txt"))).toEqual({
      status: 200,
      body: { rest: "a/b c.txt" },
    });
    expect(await (await call("/")).text()).toBe("home");
  });

  it("answers 405 with Allow for a known path and 404 for unknown paths", async () => {
    const wrongMethod = await call("/webhooks/linear");

    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("allow")).toBe("POST");
    expect((await call("/nowhere")).status).toBe(404);
    expect((await call("/mcp")).status).toBe(404);
  });

  it("keeps handler failures and non-Response results off the wire", async () => {
    const broken = await json(await call("/broken"));
    const wrong = await json(await call("/not-a-response"));

    expect(broken).toEqual({
      status: 500,
      body: { error: { code: "handler_failed", message: "Route GET /broken failed." } },
    });
    expect(JSON.stringify(broken)).not.toContain("hunter2");
    expect(wrong.status).toBe(500);
  });

  it("serves inbound routes but never treats inbound traffic as a delivery", async () => {
    const inbound = { "reintersect-ingress": "inbound" };

    expect((await call("/webhooks/github", { headers: inbound })).status).toBe(200);
    expect((await signedPing("/reintersect", inbound)).status).toBe(404);
  });

  it("keeps deliveries on /reintersect and on signed class-header requests elsewhere", async () => {
    expect(await json(await signedPing("/reintersect"))).toMatchObject({ status: 200 });
    expect(
      await json(await signedPing("/webhooks/linear", { "reintersect-delivery": "interactive" })),
    ).toMatchObject({ status: 200, body: { notice: { text: "pong" } } });
  });

  it("lets third-party signed webhooks reach a route", async () => {
    const response = await call("/webhooks/svix", {
      method: "POST",
      body: "third party",
      headers: { "webhook-id": "msg_x", "webhook-timestamp": "1", "webhook-signature": "v1,x" },
    });

    expect(await json(response)).toMatchObject({ status: 200, body: { provider: "svix" } });
  });

  it("mounts self-hosted routes beside the endpoint, with or without a stripped prefix", async () => {
    const full = await selfHostedApp.fetch(
      new Request("https://example.com/api/webhooks/github", { method: "POST", body: "a" }),
      ENV,
    );
    const stripped = await selfHostedApp.fetch(
      new Request("https://example.com/webhooks/github", { method: "POST", body: "b" }),
      ENV,
    );

    expect(appRootOf(selfHostedApp["~spec"].options)).toBe("/api");
    expect(await json(full)).toMatchObject({ status: 200, body: { body: "a" } });
    expect(await json(stripped)).toMatchObject({ status: 200, body: { body: "b" } });
  });

  it("rejects reserved, malformed and duplicate routes at runtime", () => {
    const route = (path: string) => () =>
      defineRoute({ method: "GET", path: path as "/x", handler: () => new Response() });

    expect(route("/reintersect")).toThrow(/reserved/u);
    expect(route("/mcp")).toThrow(/reserved/u);
    expect(route("/mcp/sse")).toThrow(/reserved/u);
    expect(route("relative")).toThrow(/start with/u);
    expect(route("/a/*/b")).toThrow(/final segment/u);
    expect(route("/a/:id/:id")).toThrow(/more than once/u);
    expect(() =>
      defineRoute({ method: "TRACE" as "GET", path: "/x", handler: () => new Response() }),
    ).toThrow(/unsupported method/u);
    expect(() =>
      createReintersectApp({ name: "Dupes", env: { GITHUB_SECRET: secret() } })
        .addRoute(githubHook)
        .addRoute(
          // @ts-expect-error the same method and route shape is already part of the app
          defineRoute({ method: "POST", path: "/webhooks/:name", handler: () => new Response() }),
        ),
    ).toThrow(/already part of this app/u);
    expect(route("/a/:rest/*")).toThrow(/parameter "rest"/u);
  });

  it("keeps rest and parameter routes apart, decodes literals and serves HEAD as GET", async () => {
    const app = createReintersectApp({ name: "Files" })
      .addRoute(
        defineRoute({ method: "GET", path: "/files/*", handler: () => new Response("rest") }),
      )
      .addRoute(
        defineRoute({ method: "GET", path: "/files/:name", handler: () => new Response("name") }),
      )
      .addRoute(defineRoute({ method: "GET", path: "/café", handler: () => new Response("café") }));
    const get = (path: string, method = "GET") =>
      app.fetch(new Request(`https://files.reintersect.app${path}`, { method }));
    const head = await get("/files/a", "HEAD");

    expect(await (await get("/files/a")).text()).toBe("name");
    expect(await (await get("/files/a/b")).text()).toBe("rest");
    expect(await (await get("/caf%C3%A9")).text()).toBe("café");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });
});

describe("route manifests", () => {
  const notify = defineRoute({
    method: "POST",
    path: "/notify",
    scopes: ["notifications:write"],
    handler: () => new Response(null, { status: 204 }),
  });

  it("never widens the app's scopes with routes", () => {
    const covered = createReintersectApp({ name: "Notes" })
      .addMessageAction(
        defineMessageAction(
          "notify",
          { label: "Notify", scopes: ["notifications:write"] },
          () => undefined,
        ),
      )
      .addRoute(notify);

    expect(manifestOf(covered).scopes).toEqual(["conversations:read", "notifications:write"]);
    expect(manifestOf(createReintersectApp({ name: "Bare" }).addRoute(routes[3])).scopes).toEqual(
      [],
    );
    expect(() =>
      manifestOf(Reflect.get(createReintersectApp({ name: "Wide" }), "addRoute")(notify)),
    ).toThrow(/Routes never widen the app's scopes/u);
  });
});

describe("route forInstall", () => {
  const sessions: Array<InstallSession> = [];
  const capture = {
    promise: (session: InstallSession) => {
      sessions.push(session);
      return { "~session": session };
    },
    effect: makeEffectHandlerClient,
    respond: respondWithSession,
    update: updateWithSession,
  };

  const sync = defineRoute({
    method: "POST",
    path: "/sync",
    handler: ({ reintersect }) => {
      reintersect.forInstall("inst_9");
      return new Response(null, { status: 204 });
    },
  });

  const serve = (
    spec: AppSpec,
    env: Readonly<Record<string, string>>,
    installTokens: InstallTokens,
  ) =>
    Effect.gen(function* () {
      const dedupe = yield* makeDeliveryDedupe;

      return yield* serveRequest(
        { app: spec, dedupe, installTokens, root: "", waitUntil: () => undefined },
        new Request("https://example.com/sync", { method: "POST" }),
      );
    }).pipe(
      Effect.provideService(HandlerClients, capture),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(env)))),
    );

  const lastSession = () => {
    const session = sessions.at(-1);

    if (session === undefined) throw new Error("no session was created");
    return session;
  };

  it.effect("uses the install hint header in the hosted runtime, never a client secret", () =>
    Effect.gen(function* () {
      const installTokens = yield* makeInstallTokens;
      const response = yield* serve(
        createReintersectApp({ name: "Hosted" }).addRoute(sync)["~spec"],
        {
          REINTERSECT_HOSTED: "1",
          REINTERSECT_APP_CLIENT_ID: "client_1",
          REINTERSECT_APP_CLIENT_SECRET: "must not be used",
        },
        installTokens,
      );
      const session = lastSession();

      expect(response.status).toBe(204);
      expect(session.auth._tag).toBe("Hosted");
      expect(yield* installHeaders(session)).toEqual({ "reintersect-install-request": "inst_9" });
    }),
  );

  it.effect("decides hosted mode from the runtime flag, not the manifest's hosting", () =>
    Effect.gen(function* () {
      const installTokens = yield* makeInstallTokens;
      const hostedSpec = createReintersectApp({ name: "Hosted" }).addRoute(sync)["~spec"];

      yield* serve(hostedSpec, { REINTERSECT_HOSTED: "true" }, installTokens);
      const unflagged = lastSession();
      const failure = yield* Effect.flip(installHeaders(unflagged));

      expect(unflagged.auth._tag).toBe("ClientCredentials");
      expect(failure).toMatchObject({
        _tag: "ReintersectAppConfigurationError",
        message:
          "Set REINTERSECT_APP_CLIENT_ID and REINTERSECT_APP_CLIENT_SECRET to act for an install.",
      });
    }),
  );

  it.effect("mints install tokens once per app runtime with client credentials", () =>
    Effect.gen(function* () {
      const calls: Array<{ url: string; authorization: string | null }> = [];
      const fakeFetch: typeof fetch = (input, init) => {
        calls.push({
          url: String(input),
          authorization: new Headers(init?.headers).get("authorization"),
        });
        return Promise.resolve(
          Response.json({
            token: "reiapp_minted",
            expires_at: new Date(Date.now() + 3_600_000).toISOString(),
          }),
        );
      };
      const installTokens = yield* makeInstallTokens.pipe(
        Effect.provideService(FetchHttpClient.Fetch, fakeFetch),
      );
      const app = createReintersectApp({
        name: "Self",
        hosting: "self",
        endpoint: "https://example.com/reintersect",
      }).addRoute(sync);
      const env = {
        REINTERSECT_APP_CLIENT_ID: "client_1",
        REINTERSECT_APP_CLIENT_SECRET: "secret_1",
        REINTERSECT_BASE_URL: "https://api.staging.example/",
      };

      yield* serve(app["~spec"], env, installTokens);
      const first = lastSession();
      yield* serve(app["~spec"], env, installTokens);
      const second = lastSession();

      expect(first.auth._tag).toBe("ClientCredentials");
      expect(yield* installHeaders(first)).toEqual({ authorization: "Bearer reiapp_minted" });
      expect(yield* installHeaders(second)).toEqual({ authorization: "Bearer reiapp_minted" });
      expect(calls).toEqual([
        {
          url: "https://api.staging.example/v0/apps/installs/inst_9/access-tokens",
          authorization: `Basic ${btoa("client_1:secret_1")}`,
        },
      ]);
    }),
  );

  it.effect("surfaces missing client credentials as a typed failure when the client is used", () =>
    Effect.gen(function* () {
      const installTokens = yield* makeInstallTokens;
      const app = createReintersectApp({
        name: "Self",
        hosting: "self",
        endpoint: "https://example.com/reintersect",
      }).addRoute(sync);
      const response = yield* serve(app["~spec"], {}, installTokens);
      const failure = yield* Effect.flip(installHeaders(lastSession()));

      expect(response.status).toBe(204);
      expect(failure._tag).toBe("ReintersectAppConfigurationError");
    }),
  );
});
