import type { InspectedApp } from "#cli/appModule";
import type { DevSession } from "#cli/devSession";
import type { OutboundRequest, WorkerScript } from "#cli/workerRuntime";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Effect, Either, Layer, Option, Redacted, Schema } from "effect";
import { REINTERSECT_COMPATIBILITY_DATE } from "#cli/constants";
import { makeDevRuntime } from "#cli/devRuntime";
import { WorkerRuntime } from "#cli/workerRuntime";
import { fakeHttpClient, PathLive, testBundler, testPlatform } from "./fixtures";

const BASE_URL = "https://api.example.com";

const MANIFEST = Schema.decodeUnknownSync(ReintersectAppManifestSchema)({
  schemaVersion: 1,
  name: "Hosted",
  slug: "hosted",
  hosting: "reintersect",
  scopes: [],
  egressHosts: ["api.linear.app", "*.example.org"],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
});

const SESSION: DevSession = {
  appId: "app_dev",
  slug: "hosted-1a2b",
  clientId: "rac_dev",
  devInstallId: "inst_dev",
  manifestHash: "hash_1",
  signingSecret: Redacted.make("whsec_dev"),
  playgroundUrl: "https://app.reintersect.com/dev/app_dev",
  created: true,
};

const delivery = JSON.stringify({
  id: "dlv_1",
  type: "block.render",
  timestamp: new Date().toISOString(),
  app: { id: "app_dev", slug: "hosted-1a2b", version: 1 },
  install: { id: "inst_dev", workspaceId: "ws_1", kind: "dev" },
  installToken: {
    token: "reiapp_dev",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  },
  locale: "en",
  timeZone: "UTC",
  data: {},
});

const PROJECT = {
  root: "/project",
  entry: "/project/src/app.ts",
  buildDirectory: "/project/.reintersect/build",
  devDirectory: "/project/.reintersect/dev",
};

const HOSTED_APP = {
  manifest: MANIFEST,
  iconFile: Option.none(),
  exportName: "app",
  createHandler: () => () => undefined,
} satisfies InspectedApp;

const runtimeWith = (
  scripts: Array<WorkerScript>,
  compatibilityDate = REINTERSECT_COMPATIBILITY_DATE,
) =>
  Layer.mergeAll(
    testBundler([]),
    testPlatform(),
    fakeHttpClient([], () => ({ status: 200, body: {} })),
    PathLive,
    Layer.succeed(WorkerRuntime, {
      start: (script) =>
        Effect.sync(() => {
          scripts.push(script);

          return {
            compatibilityDate,
            dispatch: () => Effect.succeed({ status: 200, headers: {}, body: "{}" }),
            reload: (next) => Effect.sync(() => void scripts.push(next)),
          };
        }),
    }),
  );

describe("reintersect dev for hosted apps", () => {
  it.scoped("runs the worker as hosted, enforces egress and injects the dev install token", () => {
    const scripts: Array<WorkerScript> = [];

    return Effect.gen(function* () {
      const runtime = yield* makeDevRuntime({
        project: PROJECT,
        devVars: {},
        port: 0,
        baseUrl: BASE_URL,
        onServer: () => Effect.void,
        onNotice: () => Effect.void,
      });

      yield* runtime.apply(HOSTED_APP, SESSION);

      const [script] = scripts;

      if (script === undefined) return expect.unreachable("the worker started");

      const outbound = (url: string, installId?: string) =>
        script.outbound({
          url,
          method: "GET",
          headers: [
            ["accept", "application/json"],
            ...(installId === undefined
              ? []
              : [["reintersect-install-request", installId] as const]),
          ],
        });
      const forwardedHeaders = Either.map(({ headers }: OutboundRequest) => headers);
      const apiUrl = `${BASE_URL}/v0/blocks/blk_1`;

      const blocked = yield* outbound("https://evil.example.net/steal");
      const plain = yield* outbound("http://api.linear.app/graphql");
      const allowed = yield* outbound("https://hooks.example.org/x", "inst_dev");
      const beforeDelivery = yield* outbound(apiUrl, "inst_dev");

      yield* runtime.replay({ method: "POST", path: "/reintersect", headers: {}, body: delivery });

      const afterDelivery = yield* outbound(apiUrl, "inst_dev");
      const otherInstall = yield* outbound(apiUrl, "inst_other");

      expect(script.bindings).toMatchObject({
        REINTERSECT_HOSTED: "1",
        REINTERSECT_BASE_URL: BASE_URL,
      });
      expect(blocked).toStrictEqual(
        Either.left({
          status: 403,
          body: {
            error: "egress_denied",
            message:
              "reintersect dev blocked a request to evil.example.net. Add the host to egress in createReintersectApp.",
          },
        }),
      );
      expect(Either.isLeft(plain)).toBe(true);
      expect(Either.map(allowed, ({ url }) => url)).toStrictEqual(
        Either.right("https://hooks.example.org/x"),
      );
      expect(forwardedHeaders(allowed)).toStrictEqual(
        Either.right([["accept", "application/json"]]),
      );
      expect(forwardedHeaders(beforeDelivery)).toStrictEqual(
        Either.right([["accept", "application/json"]]),
      );
      expect(forwardedHeaders(afterDelivery)).toStrictEqual(
        Either.right([
          ["accept", "application/json"],
          ["authorization", "Bearer reiapp_dev"],
        ]),
      );
      expect(forwardedHeaders(otherInstall)).toStrictEqual(
        Either.right([["accept", "application/json"]]),
      );
    }).pipe(Effect.provide(runtimeWith(scripts)));
  });

  it.scoped("says once when the local runtime runs an older compatibility date", () => {
    const scripts: Array<WorkerScript> = [];
    const notices: Array<string> = [];

    return Effect.gen(function* () {
      const runtime = yield* makeDevRuntime({
        project: PROJECT,
        devVars: {},
        port: 0,
        baseUrl: BASE_URL,
        onServer: () => Effect.void,
        onNotice: (text) => Effect.sync(() => void notices.push(text)),
      });

      yield* runtime.apply(HOSTED_APP, SESSION);
      yield* runtime.apply(HOSTED_APP, SESSION);

      expect(scripts).toHaveLength(2);
      expect(notices).toEqual([
        `Your local Workers runtime supports dates up to 2026-08-06, so dev runs with that date. Reintersect runs your app with ${REINTERSECT_COMPATIBILITY_DATE}.`,
      ]);
    }).pipe(Effect.provide(runtimeWith(scripts, "2026-08-06")));
  });
});
