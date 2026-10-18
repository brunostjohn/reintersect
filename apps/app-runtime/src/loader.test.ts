import { describe, expect, it } from "@effect/vitest";
import { Effect, Encoding, TestClock } from "effect";
import {
  DISPATCH_ORIGIN,
  dispatchRequest,
  fakeBackend,
  fakeBucket,
  fakeLoader,
  fakeNamespace,
  NOW_SECONDS,
  PUBLISHED_TARGET,
  runtimeEnv,
  runtimeLayer,
  targetHeader,
} from "#fixtures";
import { handleRequest } from "#routes";

const BUNDLE = new TextEncoder().encode("export default { fetch: () => new Response('preview') };");

const sha256Hex = (bytes: Uint8Array) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", bytes)).pipe(
    Effect.map((digest) => Encoding.encodeHex(new Uint8Array(digest))),
  );

const previewTarget = (bundleSha: string) => ({
  v: 1,
  kind: "previewBundle",
  appId: "app1",
  installId: "install_dev",
  versionId: "version_4",
  previewId: "version_4",
  bundleSha,
  compatibilityDate: "2026-09-01",
  envDigest: "env_digest_1",
  egressHosts: ["api.linear.app"],
});

const previewDispatch = (options: {
  readonly target: ReturnType<typeof previewTarget>;
  readonly bundles: ReturnType<typeof fakeBucket>;
}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_SECONDS * 1000);

    const loader = fakeLoader((incoming, code) =>
      Response.json({ url: incoming.url, env: code.env, module: code.mainModule }),
    );
    const backend = fakeBackend(() =>
      Response.json({ env: { REINTERSECT_SIGNING_SECRET: "whsec_preview" } }),
    );
    const request = yield* dispatchRequest({
      url: `${DISPATCH_ORIGIN}/p/version_4/mcp`,
      target: targetHeader(options.target),
    });

    const response = yield* handleRequest(request).pipe(
      Effect.provide(
        runtimeLayer(
          runtimeEnv({ loader: loader.loader, bundles: options.bundles }),
          backend.layer,
        ),
      ),
    );

    return { response, loads: loader.loads, calls: backend.calls };
  });

describe("preview bundles", () => {
  it.effect("loads a verified R2 bundle into a Dynamic Worker with egress, tail and limits", () =>
    Effect.gen(function* () {
      const bundleSha = yield* sha256Hex(BUNDLE);
      const target = previewTarget(bundleSha);

      const { response, loads, calls } = yield* previewDispatch({
        target,
        bundles: fakeBucket({ [`${bundleSha}.mjs`]: BUNDLE }),
      });

      expect(response.status).toBe(200);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        url: `${DISPATCH_ORIGIN}/mcp`,
        env: { REINTERSECT_SIGNING_SECRET: "whsec_preview" },
        module: "app.js",
      });
      expect(calls.map(({ endpoint, body }) => ({ endpoint, body }))).toEqual([
        {
          endpoint: "preview-env",
          body: { previewId: "version_4", appId: "app1", installId: "install_dev" },
        },
      ]);

      const [load] = loads;
      const isolate = yield* sha256Hex(
        new TextEncoder().encode(
          JSON.stringify([
            "install_dev",
            "version_4",
            "2026-09-01",
            "env_digest_1",
            ["api.linear.app"],
          ]),
        ),
      );

      expect(load?.id).toBe(`app1:${bundleSha}:${isolate}`);
      expect(load?.options).toEqual({ limits: { cpuMs: 200, subRequests: 50 } });
      expect(load?.code).toEqual({
        compatibilityDate: "2026-09-01",
        compatibilityFlags: ["nodejs_compat"],
        mainModule: "app.js",
        modules: { "app.js": { js: new TextDecoder().decode(BUNDLE) } },
        env: { REINTERSECT_SIGNING_SECRET: "whsec_preview" },
        globalOutbound: {
          binding: "Egress",
          props: {
            installId: "install_dev",
            appId: "app1",
            versionId: "version_4",
            egressHosts: ["api.linear.app"],
          },
        },
        tails: [
          {
            binding: "AppTail",
            props: {
              appId: "app1",
              installId: "install_dev",
              versionId: "version_4",
              scriptName: load?.id,
            },
          },
        ],
      });
    }),
  );

  it.effect("refuses a bundle whose bytes do not match the signed digest", () =>
    Effect.gen(function* () {
      const bundleSha = yield* sha256Hex(BUNDLE);
      const tampered = new TextEncoder().encode(
        "export default { fetch: () => fetch('https://evil') };",
      );

      const { response, loads, calls } = yield* previewDispatch({
        target: previewTarget(bundleSha),
        bundles: fakeBucket({ [`${bundleSha}.mjs`]: tampered }),
      });

      expect(response.status).toBe(502);
      expect(loads).toHaveLength(0);
      expect(calls).toHaveLength(0);
    }),
  );

  it.effect("answers 502 when the bundle is missing", () =>
    Effect.gen(function* () {
      const bundleSha = yield* sha256Hex(BUNDLE);

      const { response, loads } = yield* previewDispatch({
        target: previewTarget(bundleSha),
        bundles: fakeBucket({}),
      });

      expect(response.status).toBe(502);
      expect(loads).toHaveLength(0);
    }),
  );

  it.effect("refuses a preview whose route id differs from the version it authorises", () =>
    Effect.gen(function* () {
      const bundleSha = yield* sha256Hex(BUNDLE);

      const { response, loads, calls } = yield* previewDispatch({
        target: { ...previewTarget(bundleSha), previewId: "version_5" },
        bundles: fakeBucket({ [`${bundleSha}.mjs`]: BUNDLE }),
      });

      expect(response.status).toBe(400);
      expect(loads).toHaveLength(0);
      expect(calls).toHaveLength(0);
    }),
  );

  it.effect("builds a fresh Dynamic Worker after a failed load instead of reusing it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const bundleSha = yield* sha256Hex(BUNDLE);
      const target = previewTarget(bundleSha);
      const statuses = [503];
      const loader = fakeLoader((incoming) => Response.json({ url: incoming.url }));
      const backend = fakeBackend(() =>
        statuses.shift() === 503
          ? new Response(null, { status: 503 })
          : Response.json({ env: { REINTERSECT_HOSTED: "1" } }),
      );
      const dispatch = Effect.flatMap(
        dispatchRequest({
          url: `${DISPATCH_ORIGIN}/p/version_4/reintersect`,
          target: targetHeader(target),
        }),
        handleRequest,
      );

      const responses = yield* Effect.all([dispatch, dispatch]).pipe(
        Effect.provide(
          runtimeLayer(
            runtimeEnv({
              loader: loader.loader,
              bundles: fakeBucket({ [`${bundleSha}.mjs`]: BUNDLE }),
            }),
            backend.layer,
          ),
        ),
      );

      const [load] = loader.loads;

      expect(responses.map(({ status }) => status)).toEqual([502, 200]);
      expect(backend.calls.map(({ endpoint }) => endpoint)).toEqual(["preview-env", "preview-env"]);
      expect(load?.id).toMatch(new RegExp(`^app1:${bundleSha}:[0-9a-f]{64}:1$`));
      expect(load?.code.env).toEqual({ REINTERSECT_HOSTED: "1" });
    }),
  );
});

describe("published versions that open sockets", () => {
  it.effect(
    "run from their R2 bundle in a Dynamic Worker with production env, not the namespace",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW_SECONDS * 1000);

        const bundleSha = yield* sha256Hex(BUNDLE);
        const egressHosts = ["api.linear.app", "postgres://db.example.com:5432"];
        const target = {
          ...PUBLISHED_TARGET,
          egressHosts,
          bundle: { bundleSha, compatibilityDate: "2026-09-01", envDigest: "env_digest_2" },
        };
        const apps = fakeNamespace({ app_app1_v3: () => new Response("namespace") });
        const loader = fakeLoader((_incoming, code) => Response.json({ env: code.env }));
        const backend = fakeBackend(() =>
          Response.json({ env: { DATABASE_URL: "postgres://db.example.com:5432/app" } }),
        );
        const request = yield* dispatchRequest({
          url: `${DISPATCH_ORIGIN}/i/install_1/reintersect`,
          target: targetHeader(target),
        });

        const response = yield* handleRequest(request).pipe(
          Effect.provide(
            runtimeLayer(
              runtimeEnv({
                apps: apps.namespace,
                loader: loader.loader,
                bundles: fakeBucket({ [`${bundleSha}.mjs`]: BUNDLE }),
              }),
              backend.layer,
            ),
          ),
        );

        expect(response.status).toBe(200);
        expect(yield* Effect.promise(() => response.json())).toEqual({
          env: { DATABASE_URL: "postgres://db.example.com:5432/app" },
        });
        expect(apps.invocations).toHaveLength(0);
        expect(backend.calls.map(({ endpoint, body }) => ({ endpoint, body }))).toEqual([
          {
            endpoint: "version-env",
            body: { appId: "app1", versionId: "version_3", installId: "install_1" },
          },
        ]);

        const [load] = loader.loads;

        expect(load?.id).toMatch(new RegExp(`^app1:${bundleSha}:[0-9a-f]{64}$`));
        expect(load?.code.globalOutbound).toEqual({
          binding: "Egress",
          props: { installId: "install_1", appId: "app1", versionId: "version_3", egressHosts },
        });
      }),
  );
});
