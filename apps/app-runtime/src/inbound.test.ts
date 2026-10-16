import { describe, expect, it } from "@effect/vitest";
import { reintersectAppDispatchCanonicalString } from "@reintersect/api/apps/runtime";
import { Effect, Either, Encoding, TestClock } from "effect";
import {
  BACKEND_URL,
  CALLBACK_KEY,
  fakeBackend,
  fakeNamespace,
  NOW_SECONDS,
  runtimeEnv,
  runtimeLayer,
} from "#fixtures";
import { InboundTargets } from "#inbound";
import { handleRequest } from "#routes";
import { importHmacKey } from "#signature";

const INBOUND_TARGET = {
  appId: "app1",
  versionId: "version_3",
  script: "app_app1_v3",
  egressHosts: ["api.linear.app"],
};

const echoApp = async (request: Request) =>
  Response.json({ url: request.url, body: await request.text() });

const routed = (urls: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_SECONDS * 1000);

    const apps = fakeNamespace({ app_app1_v3: echoApp });
    const backend = fakeBackend(() => Response.json(INBOUND_TARGET));

    const responses = yield* Effect.forEach(urls, (url) => handleRequest(new Request(url))).pipe(
      Effect.provide(runtimeLayer(runtimeEnv({ apps: apps.namespace }), backend.layer)),
    );

    return {
      statuses: responses.map(({ status }) => status),
      lookups: backend.calls.map(({ body }) => body),
      paths: apps.invocations.map(({ request }) => new URL(request.url).pathname),
    };
  });

describe("runtime routes", () => {
  it.effect("routes dispatch, preview, inbound app and inbound slug hosts", () =>
    Effect.gen(function* () {
      const result = yield* routed([
        "https://dispatch.reintersect.app/i/install_1/reintersect",
        "https://dispatch.reintersect.app/p/version_4",
        "https://dispatch.reintersect.app/h/app1/webhooks/stripe",
        "https://linear-sync.reintersect.app/webhooks",
        "https://Linear-Sync.reintersect.app./webhooks",
      ]);

      expect(result.statuses).toEqual([401, 401, 200, 200, 200]);
      expect(result.lookups).toEqual([{ appId: "app1" }, { slug: "linear-sync" }]);
      expect(result.paths).toEqual(["/webhooks/stripe", "/webhooks", "/webhooks"]);
    }),
  );

  it.effect("refuses reserved, nested, foreign and malformed hosts and paths", () =>
    Effect.gen(function* () {
      const result = yield* routed([
        "https://reintersect.app/",
        "https://staging.reintersect.app/",
        "https://www.reintersect.app/",
        "https://dispatch.reintersect.app/x/install_1/",
        "https://dispatch.reintersect.app/i/",
        "https://a.b.reintersect.app/",
        "https://ab.reintersect.app/",
        "https://linear.reintersect.com/",
        "https://evilreintersect.app/",
      ]);

      expect(result.statuses).toEqual(Array.from({ length: 9 }, () => 404));
      expect(result.lookups).toHaveLength(0);
      expect(result.paths).toHaveLength(0);
    }),
  );
});

describe("inbound app traffic", () => {
  it.effect("resolves the slug once, strips client headers and marks the request inbound", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const apps = fakeNamespace({ app_app1_v3: echoApp });
      const backend = fakeBackend(() => Response.json(INBOUND_TARGET));
      const inbound = () =>
        new Request("https://linear-sync.reintersect.app/webhooks/linear?delivery=9", {
          method: "POST",
          body: '{"action":"create"}',
          headers: {
            "content-type": "application/json",
            "linear-signature": "abc",
            "webhook-id": "third-party-id",
            "reintersect-install": "install_spoofed",
            "reintersect-ingress": "dispatch",
            "reintersect-dispatch": "forged",
          },
        });

      const responses = yield* Effect.forEach([inbound(), inbound()], handleRequest).pipe(
        Effect.provide(runtimeLayer(runtimeEnv({ apps: apps.namespace }), backend.layer)),
      );

      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
      expect(backend.calls.map(({ endpoint, body }) => ({ endpoint, body }))).toEqual([
        { endpoint: "inbound-target", body: { slug: "linear-sync" } },
      ]);

      const [invocation] = apps.invocations;

      expect(invocation?.request.url).toBe(
        "https://linear-sync.reintersect.app/webhooks/linear?delivery=9",
      );
      expect(invocation?.options).toEqual({
        limits: { cpuMs: 50, subRequests: 50 },
        outbound: {
          installId: null,
          appId: "app1",
          versionId: "version_3",
          egressHosts: ["api.linear.app"],
        },
      });
      expect(Object.fromEntries(invocation?.request.headers ?? [])).toEqual({
        "content-type": "application/json",
        "linear-signature": "abc",
        "webhook-id": "third-party-id",
        "reintersect-app": "app1",
        "reintersect-version": "version_3",
        "reintersect-ingress": "inbound",
      });
    }),
  );

  it.effect("signs the lookup callback with the callback key over the body digest", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const backend = fakeBackend(() => Response.json(INBOUND_TARGET));

      yield* handleRequest(new Request("https://dispatch.reintersect.app/h/app1/hooks")).pipe(
        Effect.provide(
          runtimeLayer(
            runtimeEnv({ apps: fakeNamespace({ app_app1_v3: echoApp }).namespace }),
            backend.layer,
          ),
        ),
      );

      const [call] = backend.calls;
      const headers = call?.headers ?? {};
      const key = yield* importHmacKey("APP_RUNTIME_CALLBACK_KEY", CALLBACK_KEY);
      const digest = yield* Effect.promise(() =>
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(call?.raw)),
      );
      const canonical = reintersectAppDispatchCanonicalString({
        method: "POST",
        path: "/internal/apps/inbound-target",
        webhookId: headers["webhook-id"] ?? "",
        timestamp: headers["webhook-timestamp"] ?? "",
        target: headers["reintersect-dispatch-target"] ?? "",
      });
      const verified = yield* Effect.promise(() =>
        crypto.subtle.verify(
          "HMAC",
          key,
          Either.getOrThrow(Encoding.decodeBase64(headers["reintersect-dispatch"] ?? "")),
          new TextEncoder().encode(canonical),
        ),
      );

      expect(call?.body).toEqual({ appId: "app1" });
      expect(call?.url).toBe(`${BACKEND_URL}/internal/apps/inbound-target`);
      expect(headers["webhook-timestamp"]).toBe(`${NOW_SECONDS}`);
      expect(headers["webhook-id"]).toMatch(/^msg_/);
      expect(headers["reintersect-dispatch-target"]).toBe(
        `sha256=${Encoding.encodeBase64Url(new Uint8Array(digest))}`,
      );
      expect(verified).toBe(true);
    }),
  );

  it.effect("caches an unknown slug as not found and refuses a mismatched app id", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const apps = fakeNamespace({ app_app1_v3: echoApp });
      const missing = fakeBackend(() => new Response(null, { status: 404 }));
      const mismatched = fakeBackend(() => Response.json(INBOUND_TARGET));

      const unknown = yield* Effect.forEach(
        [
          new Request("https://ghost-app.reintersect.app/"),
          new Request("https://ghost-app.reintersect.app/"),
        ],
        handleRequest,
      ).pipe(Effect.provide(runtimeLayer(runtimeEnv({ apps: apps.namespace }), missing.layer)));
      const foreign = yield* handleRequest(
        new Request("https://dispatch.reintersect.app/h/app2/hooks"),
      ).pipe(Effect.provide(runtimeLayer(runtimeEnv({ apps: apps.namespace }), mismatched.layer)));

      expect(unknown.map(({ status }) => status)).toEqual([404, 404]);
      expect(missing.calls).toHaveLength(1);
      expect(foreign.status).toBe(404);
      expect(apps.invocations).toHaveLength(0);
    }),
  );

  it.effect("answers 503 when the backend cannot resolve the target", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const response = yield* handleRequest(
        new Request("https://linear-sync.reintersect.app/"),
      ).pipe(
        Effect.provide(
          runtimeLayer(runtimeEnv(), fakeBackend(() => Response.json({ appId: "app1" })).layer),
        ),
      );

      expect(response.status).toBe(503);
    }),
  );

  it.effect("keeps caching real apps after unknown hosts fill the cache", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const backend = fakeBackend((_endpoint, body) =>
        JSON.stringify(body) === JSON.stringify({ slug: "linear-sync" })
          ? Response.json(INBOUND_TARGET)
          : new Response(null, { status: 404 }),
      );

      yield* Effect.gen(function* () {
        const targets = yield* InboundTargets;

        yield* Effect.forEach(
          Array.from({ length: 1001 }, (_, index) => ({ slug: `ghost-${index}` })),
          targets.resolve,
        );
        yield* targets.resolve({ slug: "linear-sync" });
        yield* targets.resolve({ slug: "linear-sync" });
      }).pipe(Effect.provide(runtimeLayer(runtimeEnv(), backend.layer)));

      expect(
        backend.calls.filter(({ body }) => JSON.stringify(body) === '{"slug":"linear-sync"}'),
      ).toHaveLength(1);
      expect(backend.calls).toHaveLength(1002);
    }),
  );
});
