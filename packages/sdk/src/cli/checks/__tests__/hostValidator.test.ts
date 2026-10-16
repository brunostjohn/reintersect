import type { FakeRoutes, RecordedRequest } from "#cli/__tests__/fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Schema } from "effect";
import {
  CredentialsLive,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  signedInEnvironment,
  testEnvironment,
} from "#cli/__tests__/fixtures";
import { HostCatalog } from "#cli/checks/hostCatalog";
import { HostCatalogLive } from "#cli/checks/hostValidator";
import { renderBlocks } from "#cli/checks/render";
import { treeFindings } from "#cli/checks/trees";
import { goodApp } from "./fixtures";
import { codes } from "./support";

interface LiveCatalogOptions {
  readonly environment: ReturnType<typeof testEnvironment>;
  readonly requests: Array<RecordedRequest>;
  readonly routes: FakeRoutes;
}

const liveCatalog = ({ environment, requests, routes }: LiveCatalogOptions) =>
  HostCatalogLive.pipe(
    Layer.provideMerge(Layer.merge(CredentialsLive, fakeHttpClient(requests, routes))),
    Layer.provideMerge(Layer.mergeAll(environment, memoryFileSystem(new Map()), PathLive)),
  );

const checkGoodApp = Effect.gen(function* () {
  const { rendered } = yield* renderBlocks(goodApp["~spec"], {});

  return yield* treeFindings(goodApp["~spec"], rendered);
});

const TREE = { type: "uiBlock", attrs: { catalog: 1, summary: "Tree" }, content: [] } as const;

const CheckedTreesSchema = Schema.Struct({
  trees: Schema.Array(Schema.Struct({ key: Schema.String })),
});

describe("reintersect check full validator", () => {
  it.effect("sends every rendered tree in one request when signed in", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const findings = yield* checkGoodApp;

      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        method: "POST",
        path: "/v0/apps/check/trees",
        authorization: "Bearer rei_test_key",
        json: {
          trees: [
            { key: "0", tree: { type: "uiBlock" } },
            { key: "1", tree: { type: "uiBlock" } },
          ],
        },
      });
      expect(codes(findings)).toStrictEqual(["block-tree-invalid"]);
      expect(findings[0]?.message).toBe(
        'Block "review" renders a tree Reintersect rejects: content.0: Unknown node uiMarquee',
      );
    }).pipe(
      Effect.provide(
        liveCatalog({
          environment: signedInEnvironment(),
          requests,
          routes: () => ({
            status: 200,
            body: {
              results: [
                {
                  key: "0",
                  issues: [
                    {
                      code: "unknownNode",
                      path: ["content", 0],
                      message: "Unknown node uiMarquee",
                    },
                  ],
                },
                { key: "1", issues: [] },
              ],
            },
          }),
        }),
      ),
    );
  });

  it.effect("sends more than 100 trees in batches of 100 and keeps their order", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const catalog = yield* HostCatalog;

      const issues = yield* catalog.validator(Array.makeBy(150, () => TREE));

      expect(
        requests.map(({ json }) => Schema.decodeUnknownSync(CheckedTreesSchema)(json).trees),
      ).toMatchObject([{ length: 100 }, { length: 50 }]);
      expect(issues).toHaveLength(150);
      expect(issues[120]).toStrictEqual(["content: Unknown node uiMarquee"]);
      expect(Array.filter(issues, Array.isNonEmptyReadonlyArray)).toHaveLength(1);
    }).pipe(
      Effect.provide(
        liveCatalog({
          environment: signedInEnvironment(),
          requests,
          routes: ({ json }) => ({
            status: 200,
            body: {
              results: Schema.decodeUnknownSync(CheckedTreesSchema)(json).trees.map(({ key }) => ({
                key,
                issues:
                  key === "120"
                    ? [
                        {
                          code: "unknownNode",
                          path: ["content"],
                          message: "Unknown node uiMarquee",
                        },
                      ]
                    : [],
              })),
            },
          }),
        }),
      ),
    );
  });

  it.effect("checks locally without a request or a note when signed out", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const findings = yield* checkGoodApp;

      expect(requests).toStrictEqual([]);
      expect(findings).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        liveCatalog({
          environment: testEnvironment(),
          requests,
          routes: () => ({ status: 500, body: {} }),
        }),
      ),
    );
  });

  it.effect("falls back to the local rules when the key is rejected or the API is down", () =>
    Effect.gen(function* () {
      const rejected = yield* checkGoodApp.pipe(
        Effect.provide(
          liveCatalog({
            environment: signedInEnvironment(),
            requests: [],
            routes: () => ({
              status: 401,
              body: {
                _tag: "ReintersectAppTokenInvalidError",
                message: "The developer token expired.",
                path: [],
              },
            }),
          }),
        ),
      );
      const outage = yield* checkGoodApp.pipe(
        Effect.provide(
          liveCatalog({
            environment: signedInEnvironment(),
            requests: [],
            routes: () => ({ status: 503, body: { message: "down" } }),
          }),
        ),
      );

      expect(rejected).toStrictEqual([]);
      expect(outage).toStrictEqual([]);
    }),
  );
});
