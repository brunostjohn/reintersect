import { describe, expect, it } from "@effect/vitest";
import { Effect, TestClock } from "effect";
import {
  DISPATCH_ORIGIN,
  dispatchRequest,
  fakeBackend,
  fakeNamespace,
  NOW_SECONDS,
  PUBLISHED_TARGET,
  runtimeEnv,
  runtimeLayer,
  targetHeader,
} from "#fixtures";
import { handleRequest } from "#routes";

const PUBLISHED_URL = `${DISPATCH_ORIGIN}/i/install_1/reintersect?attempt=1`;

const echoApp = async (request: Request) =>
  Response.json({ url: request.url, method: request.method, body: await request.text() });

const dispatchThrough = (namespace: DispatchNamespace, request: Request) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_SECONDS * 1000);

    return yield* handleRequest(request);
  }).pipe(
    Effect.provide(
      runtimeLayer(
        runtimeEnv({ apps: namespace }),
        fakeBackend(() => new Response(null, { status: 500 })).layer,
      ),
    ),
  );

describe("signed dispatch", () => {
  it.effect("forwards a published delivery to its script with limits and outbound params", () =>
    Effect.gen(function* () {
      const apps = fakeNamespace({ app_app1_v3: echoApp });
      const request = yield* dispatchRequest({
        url: PUBLISHED_URL,
        target: targetHeader(PUBLISHED_TARGET),
        body: '{"type":"block.render"}',
        headers: {
          "content-type": "application/json",
          "webhook-signature": "v1,app-signature",
          "reintersect-delivery": "interactive",
          "reintersect-version": "spoofed",
        },
      });

      const response = yield* dispatchThrough(apps.namespace, request);

      expect(response.status).toBe(200);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        url: `${DISPATCH_ORIGIN}/reintersect?attempt=1`,
        method: "POST",
        body: '{"type":"block.render"}',
      });

      const [invocation] = apps.invocations;
      const forwarded = Object.fromEntries(invocation?.request.headers ?? []);

      expect(invocation?.script).toBe("app_app1_v3");
      expect(invocation?.options).toEqual({
        limits: { cpuMs: 50, subRequests: 50 },
        outbound: {
          installId: "install_1",
          appId: "app1",
          versionId: "version_3",
          egressHosts: ["api.linear.app", "*.example.com"],
        },
      });
      expect(forwarded).toMatchObject({
        "content-type": "application/json",
        "webhook-id": "msg_2mJ8Zr4Q",
        "webhook-signature": "v1,app-signature",
        "reintersect-delivery": "interactive",
        "reintersect-app": "app1",
        "reintersect-install": "install_1",
        "reintersect-version": "version_3",
        "reintersect-ingress": "dispatch",
      });
      expect(forwarded).not.toHaveProperty("reintersect-dispatch");
      expect(forwarded).not.toHaveProperty("reintersect-dispatch-target");
    }),
  );

  it.effect("gives MCP calls the larger CPU budget", () =>
    Effect.gen(function* () {
      const apps = fakeNamespace({ app_app1_v3: echoApp });
      const mcp = yield* dispatchRequest({
        url: `${DISPATCH_ORIGIN}/i/install_1/mcp`,
        target: targetHeader(PUBLISHED_TARGET),
      });
      const nested = yield* dispatchRequest({
        url: `${DISPATCH_ORIGIN}/i/install_1/mcp/messages`,
        target: targetHeader(PUBLISHED_TARGET),
      });
      const lookalike = yield* dispatchRequest({
        url: `${DISPATCH_ORIGIN}/i/install_1/mcpx`,
        target: targetHeader(PUBLISHED_TARGET),
      });

      yield* dispatchThrough(apps.namespace, mcp);
      yield* dispatchThrough(apps.namespace, nested);
      yield* dispatchThrough(apps.namespace, lookalike);

      expect(apps.invocations.map(({ options }) => options?.limits?.cpuMs)).toEqual([200, 200, 50]);
    }),
  );

  it.effect(
    "rejects unsigned, mismatched, retired and malformed targets before invoking anything",
    () =>
      Effect.gen(function* () {
        const apps = fakeNamespace({ app_app1_v3: echoApp, preview_p1: echoApp });
        const otherInstall = yield* dispatchRequest({
          url: `${DISPATCH_ORIGIN}/i/install_2/reintersect`,
          target: targetHeader(PUBLISHED_TARGET),
        });
        const previewPath = yield* dispatchRequest({
          url: `${DISPATCH_ORIGIN}/p/install_1/reintersect`,
          target: targetHeader(PUBLISHED_TARGET),
        });
        const foreignScript = yield* dispatchRequest({
          url: PUBLISHED_URL,
          target: targetHeader({ ...PUBLISHED_TARGET, script: "app_app2_v3" }),
        });
        const newerVersion = yield* dispatchRequest({
          url: PUBLISHED_URL,
          target: targetHeader({ ...PUBLISHED_TARGET, v: 2 }),
        });
        const retiredPreviewScript = yield* dispatchRequest({
          url: `${DISPATCH_ORIGIN}/p/version_4/reintersect`,
          target: targetHeader({
            v: 1,
            kind: "previewScript",
            appId: "app1",
            installId: "install_dev",
            versionId: "version_4",
            previewId: "version_4",
            script: "preview_p1",
            egressHosts: [],
          }),
        });
        const signed = yield* dispatchRequest({
          url: PUBLISHED_URL,
          target: targetHeader(PUBLISHED_TARGET),
        });
        const resigned = new Request(signed, {
          headers: { ...Object.fromEntries(signed.headers), "reintersect-dispatch": "AAAA" },
        });

        const statuses = yield* Effect.forEach(
          [otherInstall, previewPath, foreignScript, newerVersion, retiredPreviewScript, resigned],
          (request) =>
            dispatchThrough(apps.namespace, request).pipe(
              Effect.map((response) => response.status),
            ),
        );

        expect(statuses).toEqual([400, 400, 400, 400, 400, 401]);
        expect(apps.invocations).toHaveLength(0);
      }),
  );

  it.effect("ignores fields a newer backend adds to the signed target", () =>
    Effect.gen(function* () {
      const apps = fakeNamespace({ app_app1_v3: echoApp });
      const request = yield* dispatchRequest({
        url: PUBLISHED_URL,
        target: targetHeader({ ...PUBLISHED_TARGET, region: "weur" }),
      });

      const response = yield* dispatchThrough(apps.namespace, request);

      expect(response.status).toBe(200);
      expect(apps.invocations.map(({ script }) => script)).toEqual(["app_app1_v3"]);
    }),
  );

  it.effect("answers 404 for a missing script and 502 when the app fails", () =>
    Effect.gen(function* () {
      const apps = fakeNamespace({
        app_app1_v4: () => Promise.reject(new Error("Worker exceeded CPU time limit.")),
      });
      const missing = yield* dispatchRequest({
        url: PUBLISHED_URL,
        target: targetHeader(PUBLISHED_TARGET),
      });
      const failing = yield* dispatchRequest({
        url: PUBLISHED_URL,
        target: targetHeader({ ...PUBLISHED_TARGET, script: "app_app1_v4" }),
      });

      const notFound = yield* dispatchThrough(apps.namespace, missing);
      const failed = yield* dispatchThrough(apps.namespace, failing);

      expect(notFound.status).toBe(404);
      expect(yield* Effect.promise(() => notFound.json())).toEqual({ error: "app_not_found" });
      expect(failed.status).toBe(502);
    }),
  );
});
