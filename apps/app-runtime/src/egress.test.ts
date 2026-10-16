import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { EgressCredentials, egressResponse } from "#egress";
import { EGRESS_PARAMS, fakeBackend, NOW_SECONDS, runtimeEnv, runtimeLayer } from "#fixtures";
import { egressDenial } from "#network";

const API_HOST = "api.reintersect.com";

const denialFor = (url: string, egressHosts: ReadonlyArray<string> = EGRESS_PARAMS.egressHosts) =>
  Option.getOrNull(egressDenial({ url: new URL(url), egressHosts, apiHost: API_HOST }));

const upstream = () =>
  vi.fn<typeof fetch>((input, init) => {
    const request = new Request(input, init);

    return Promise.resolve(
      Response.json({
        url: request.url,
        redirect: request.redirect,
        authorization: request.headers.get("authorization"),
        app: request.headers.get("x-app"),
        installRequest: request.headers.get("reintersect-install-request"),
      }),
    );
  });

const egressLayer = (
  reply: (endpoint: string, body: unknown) => Response,
  transport: typeof fetch,
) => {
  const backend = fakeBackend(reply);

  return {
    backend,
    layer: EgressCredentials.Default.pipe(
      Layer.provideMerge(runtimeLayer(runtimeEnv(), backend.layer)),
      Layer.provideMerge(Layer.succeed(FetchHttpClient.Fetch, transport)),
    ),
  };
};

describe("egress policy", () => {
  it("allows manifest hosts, wildcard subdomains and the API host over https", () => {
    expect(denialFor("https://api.linear.app/graphql")).toBeNull();
    expect(denialFor("https://hooks.example.com/x")).toBeNull();
    expect(denialFor("https://deep.hooks.example.com/x")).toBeNull();
    expect(denialFor("https://api.linear.app./graphql")).toBeNull();
    expect(denialFor("https://api.linear.app:443/graphql")).toBeNull();
    expect(denialFor(`https://${API_HOST}/v0/blocks`, [])).toBeNull();
  });

  it("denies other schemes, ports, credentials, private networks and unlisted hosts", () => {
    expect(denialFor("http://api.linear.app/graphql")).toBe("Protocol");
    expect(denialFor("https://api.linear.app:8443/graphql")).toBe("Port");
    expect(denialFor("https://user:pass@api.linear.app/")).toBe("Userinfo");
    expect(denialFor("https://example.com/")).toBe("HostNotAllowed");
    expect(denialFor("https://linear.app/")).toBe("HostNotAllowed");
    expect(denialFor("https://api.linear.app.evil.com/")).toBe("HostNotAllowed");

    for (const host of [
      "localhost",
      "localhost.",
      "printer.local",
      "metadata.google.internal",
      "vault.internal",
      "10.0.0.8",
      "127.0.0.1",
      "0x7f.1",
      "2130706433",
      "169.254.169.254",
      "172.20.1.1",
      "192.168.1.1",
      "100.100.100.200",
      "0.0.0.0",
      "[::1]",
      "[::]",
      "[fd00::1]",
      "[fe80::1]",
      "[::ffff:10.0.0.1]",
      "[::ffff:169.254.169.254]",
    ]) {
      expect(denialFor(`https://${host}/`, [host.replace(/^\[|\]$/g, "")])).toBe("PrivateNetwork");
    }

    expect(denialFor("https://app.reintersect.com/", ["*.reintersect.com"])).toBe("HostNotAllowed");
    expect(denialFor("https://reintersect.app/", ["reintersect.app"])).toBe("HostNotAllowed");
    expect(
      denialFor("https://dev.api-internal.corp.reintersect.com/internal/apps/logs", [
        "dev.api-internal.corp.reintersect.com",
      ]),
    ).toBe("HostNotAllowed");
    expect(denialFor("https://8.8.8.8/", ["8.8.8.8"])).toBeNull();
    expect(denialFor("https://[2606:4700::1111]/", [])).toBe("HostNotAllowed");
  });
});

describe("egress gateway", () => {
  it.effect("injects backend credentials over app headers on calls to the Reintersect API", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const transport = upstream();
      const { backend, layer } = egressLayer(
        () => Response.json({ headers: { Authorization: "Bearer install-token" }, ttlSeconds: 30 }),
        transport,
      );
      const outgoing = () =>
        new Request(`https://${API_HOST}/v0/blocks`, {
          headers: { authorization: "Bearer app-guess", "x-app": "kept" },
        });

      const first = yield* egressResponse(outgoing(), EGRESS_PARAMS).pipe(Effect.provide(layer));
      const delivered = yield* Effect.promise(() => first.json());

      expect(delivered).toEqual({
        url: `https://${API_HOST}/v0/blocks`,
        redirect: "manual",
        authorization: "Bearer install-token",
        app: "kept",
        installRequest: null,
      });
      expect(backend.calls.map(({ endpoint, body }) => ({ endpoint, body }))).toEqual([
        {
          endpoint: "egress-credentials",
          body: { installId: "install_1", appId: "app1", versionId: "version_3", host: API_HOST },
        },
      ]);
    }),
  );

  it.effect("sends third-party calls with the app's own headers and no backend callback", () =>
    Effect.gen(function* () {
      const transport = upstream();
      const { backend, layer } = egressLayer(() => new Response(null, { status: 500 }), transport);

      const response = yield* egressResponse(
        new Request("https://api.linear.app/graphql", {
          headers: { authorization: "Bearer linear-token" },
        }),
        EGRESS_PARAMS,
      ).pipe(Effect.provide(layer));

      expect(yield* Effect.promise(() => response.json())).toMatchObject({
        url: "https://api.linear.app/graphql",
        authorization: "Bearer linear-token",
      });
      expect(backend.calls).toHaveLength(0);
    }),
  );

  it.effect("reuses cached credentials until their ttl lapses", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const { backend, layer } = egressLayer(
        () => Response.json({ headers: { authorization: "Bearer t" }, ttlSeconds: 30 }),
        upstream(),
      );

      const send = egressResponse(new Request(`https://${API_HOST}/v0/blocks`), EGRESS_PARAMS);

      yield* Effect.gen(function* () {
        yield* send;
        yield* send;
        yield* TestClock.adjust("31 seconds");
        yield* send;
      }).pipe(Effect.provide(layer));

      expect(backend.calls).toHaveLength(2);
    }),
  );

  it.effect(
    "turns an install request to the API into a credential callback and strips the header",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_SECONDS * 1000);

        const { backend, layer } = egressLayer(
          () => Response.json({ headers: { authorization: "Bearer install-9" }, ttlSeconds: 30 }),
          upstream(),
        );

        const response = yield* egressResponse(
          new Request(`https://${API_HOST}/v0/blocks`, {
            headers: { "reintersect-install-request": "install_9" },
          }),
          EGRESS_PARAMS,
        ).pipe(Effect.provide(layer));

        expect(yield* Effect.promise(() => response.json())).toMatchObject({
          url: `https://${API_HOST}/v0/blocks`,
          authorization: "Bearer install-9",
          installRequest: null,
        });
        expect(backend.calls.map(({ body }) => body)).toEqual([
          {
            installId: "install_1",
            appId: "app1",
            versionId: "version_3",
            host: API_HOST,
            requestedInstallId: "install_9",
          },
        ]);
      }),
  );

  it.effect("caches install-request credentials by the install they were issued for", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const { backend, layer } = egressLayer(
        () => Response.json({ headers: { authorization: "Bearer t" }, ttlSeconds: 30 }),
        upstream(),
      );
      const apiCall = (headers: Readonly<Record<string, string>>) =>
        new Request(`https://${API_HOST}/v0/blocks`, { headers });

      const asInstall9 = () =>
        egressResponse(apiCall({ "reintersect-install-request": "install_9" }), {
          ...EGRESS_PARAMS,
          installId: null,
        });

      yield* Effect.gen(function* () {
        yield* asInstall9();
        yield* asInstall9();
        yield* egressResponse(apiCall({}), EGRESS_PARAMS);
        yield* egressResponse(apiCall({ "reintersect-install-request": "install_1" }), {
          ...EGRESS_PARAMS,
          installId: "install_9",
        });
      }).pipe(Effect.provide(layer));

      expect(backend.calls.map(({ body }) => body)).toEqual([
        {
          installId: null,
          appId: "app1",
          versionId: "version_3",
          host: API_HOST,
          requestedInstallId: "install_9",
        },
        { installId: "install_1", appId: "app1", versionId: "version_3", host: API_HOST },
        {
          installId: "install_9",
          appId: "app1",
          versionId: "version_3",
          host: API_HOST,
          requestedInstallId: "install_1",
        },
      ]);
    }),
  );

  it.effect("never reuses one version's credentials for another version of the app", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const { backend, layer } = egressLayer(
        () => Response.json({ headers: { authorization: "Bearer t" }, ttlSeconds: 30 }),
        upstream(),
      );
      const asInstall = () =>
        new Request(`https://${API_HOST}/v0/blocks`, {
          headers: { "reintersect-install-request": "install_1" },
        });

      yield* Effect.gen(function* () {
        yield* egressResponse(asInstall(), EGRESS_PARAMS);
        yield* egressResponse(asInstall(), { ...EGRESS_PARAMS, versionId: "version_4" });
      }).pipe(Effect.provide(layer));

      expect(backend.calls.map(({ body }) => body)).toEqual([
        {
          installId: "install_1",
          appId: "app1",
          versionId: "version_3",
          host: API_HOST,
          requestedInstallId: "install_1",
        },
        {
          installId: "install_1",
          appId: "app1",
          versionId: "version_4",
          host: API_HOST,
          requestedInstallId: "install_1",
        },
      ]);
    }),
  );

  it.effect("rejects a malformed install request without asking the backend", () =>
    Effect.gen(function* () {
      const transport = upstream();
      const { backend, layer } = egressLayer(() => Response.json({ headers: {} }), transport);

      const response = yield* egressResponse(
        new Request(`https://${API_HOST}/v0/blocks`, {
          headers: { "reintersect-install-request": "install_1, install_2" },
        }),
        EGRESS_PARAMS,
      ).pipe(Effect.provide(layer));

      expect(response.status).toBe(400);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        error: "install_request_invalid",
      });
      expect(backend.calls).toHaveLength(0);
      expect(transport).not.toHaveBeenCalled();
    }),
  );

  it.effect(
    "strips an install request header bound for other hosts without asking the backend",
    () =>
      Effect.gen(function* () {
        const { backend, layer } = egressLayer(
          () => Response.json({ headers: {}, ttlSeconds: 30 }),
          upstream(),
        );

        const responses = yield* Effect.forEach(["install_9", "not an id"], (installRequest) =>
          egressResponse(
            new Request("https://api.linear.app/graphql", {
              headers: { "reintersect-install-request": installRequest },
            }),
            EGRESS_PARAMS,
          ),
        ).pipe(Effect.provide(layer));
        const delivered = yield* Effect.forEach(responses, (response) =>
          Effect.promise(() => response.json()),
        );

        expect(delivered).toMatchObject([{ installRequest: null }, { installRequest: null }]);
        expect(backend.calls).toHaveLength(0);
      }),
  );

  it.effect("shares one callback between concurrent requests but keeps no zero ttl result", () =>
    Effect.gen(function* () {
      const { backend, layer } = egressLayer(
        () => Response.json({ headers: {}, ttlSeconds: 0 }),
        upstream(),
      );

      const send = egressResponse(new Request(`https://${API_HOST}/v0/blocks`), EGRESS_PARAMS);

      yield* Effect.gen(function* () {
        yield* Effect.all([send, send], { concurrency: "unbounded" });
        yield* TestClock.adjust("1 millis");
        yield* send;
      }).pipe(Effect.provide(layer));

      expect(backend.calls).toHaveLength(2);
    }),
  );

  it.effect("retries the backend after a failed credential callback", () =>
    Effect.gen(function* () {
      const replies = [500];
      const { backend, layer } = egressLayer(
        () =>
          replies.shift() === 500
            ? new Response(null, { status: 500 })
            : Response.json({ headers: { authorization: "Bearer t" }, ttlSeconds: 30 }),
        upstream(),
      );

      const send = egressResponse(new Request(`https://${API_HOST}/v0/blocks`), EGRESS_PARAMS);

      const statuses = yield* Effect.gen(function* () {
        const failed = yield* send;

        yield* TestClock.adjust("1 millis");

        const recovered = yield* send;

        return [failed.status, recovered.status];
      }).pipe(Effect.provide(layer));

      expect(statuses).toEqual([502, 200]);
      expect(backend.calls).toHaveLength(2);
    }),
  );

  it.effect(
    "blocks denied hosts without asking the backend and fails closed on backend errors",
    () =>
      Effect.gen(function* () {
        const transport = upstream();
        const denied = egressLayer(() => Response.json({ headers: {} }), transport);
        const broken = egressLayer(() => new Response("nope", { status: 500 }), transport);

        const blocked = yield* egressResponse(
          new Request("https://169.254.169.254/latest/meta-data"),
          EGRESS_PARAMS,
        ).pipe(Effect.provide(denied.layer));
        const unavailable = yield* egressResponse(
          new Request(`https://${API_HOST}/v0/blocks`),
          EGRESS_PARAMS,
        ).pipe(Effect.provide(broken.layer));

        expect(blocked.status).toBe(403);
        expect(yield* Effect.promise(() => blocked.json())).toEqual({ error: "egress_denied" });
        expect(denied.backend.calls).toHaveLength(0);
        expect(unavailable.status).toBe(502);
        expect(transport).not.toHaveBeenCalled();
      }),
  );

  it.effect("answers 502 when the upstream request itself fails", () =>
    Effect.gen(function* () {
      const { layer } = egressLayer(
        () => Response.json({ headers: {} }),
        () => Promise.reject(new TypeError("fetch failed")),
      );

      const response = yield* egressResponse(
        new Request("https://api.linear.app/graphql"),
        EGRESS_PARAMS,
      ).pipe(Effect.provide(layer));

      expect(response.status).toBe(502);
    }),
  );
});
