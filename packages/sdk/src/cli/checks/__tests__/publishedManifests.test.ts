import type { FakeRoutes, RecordedRequest } from "#cli/__tests__/fixtures";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Effect, Layer, Option, Schema } from "effect";
import {
  CredentialsLive,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  signedInEnvironment,
} from "#cli/__tests__/fixtures";
import { escalationFindings } from "#cli/checks/escalation";
import { PublishedManifestsLive } from "#cli/checks/publishedManifests";
import { goodApp } from "./fixtures";
import { checkInput, codes } from "./support";

const input = { ...checkInput(goodApp), appId: Option.some("app_1") };

const nextManifest = Option.getOrThrow(input.app.manifest);

const liveManifests = (requests: Array<RecordedRequest>, routes: FakeRoutes) =>
  PublishedManifestsLive.pipe(
    Layer.provideMerge(Layer.merge(CredentialsLive, fakeHttpClient(requests, routes))),
    Layer.provideMerge(
      Layer.mergeAll(signedInEnvironment(), memoryFileSystem(new Map()), PathLive),
    ),
  );

const notFound =
  (tag: string): FakeRoutes =>
  () => ({
    status: 404,
    body: { _tag: tag, message: "Not found", path: [], appId: "app_1", target: "production" },
  });

describe("reintersect check published manifest", () => {
  it.effect("compares access with the production manifest from the API", () => {
    const requests: Array<RecordedRequest> = [];
    const published = Schema.encodeSync(ReintersectAppManifestSchema)({
      ...nextManifest,
      scopes: [],
    });

    return Effect.gen(function* () {
      const findings = yield* escalationFindings({
        ...input,
        app: {
          ...input.app,
          manifest: Option.some({ ...nextManifest, scopes: ["blocks:write"] }),
        },
      });

      expect(requests).toMatchObject([
        {
          method: "GET",
          path: "/v0/apps/app_1/manifest",
          search: "?target=production",
          authorization: "Bearer rei_test_key",
        },
      ]);
      expect(codes(findings)).toStrictEqual(["access-widened"]);
      expect(findings[0]?.message).toContain("adds the scope blocks:write");
    }).pipe(
      Effect.provide(
        liveManifests(requests, () => ({
          status: 200,
          body: {
            version: { id: "version_2", number: 2, createdAt: "2026-10-05T00:00:00.000Z" },
            manifest: published,
          },
        })),
      ),
    );
  });

  it.effect("explains a missing production version, a missing app and an outage", () =>
    Effect.gen(function* () {
      const messages = yield* Effect.forEach(
        [
          notFound("ReintersectAppVersionNotFoundError"),
          notFound("ReintersectAppNotFoundError"),
          (): ReturnType<FakeRoutes> => ({ status: 503, body: { message: "down" } }),
        ],
        (routes) =>
          escalationFindings(input).pipe(
            Effect.map((findings) => findings.map(({ code, message }) => [code, message])),
            Effect.provide(liveManifests([], routes)),
          ),
      );

      expect(messages).toStrictEqual([
        [
          [
            "access-not-compared",
            "No version is published yet, so there's no access to compare with.",
          ],
        ],
        [
          [
            "access-not-compared",
            "Couldn't find the app app_1 on Reintersect, so access changes weren't compared. Check --app or REINTERSECT_APP_ID.",
          ],
        ],
        [
          [
            "access-not-compared",
            "Couldn't reach Reintersect, so access changes weren't compared.",
          ],
        ],
      ]);
    }),
  );
});
