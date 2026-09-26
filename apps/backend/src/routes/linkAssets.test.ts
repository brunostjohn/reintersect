import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { S3Service } from "@reintersect/effect/services";
import { Array, Context, Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { LinkAssetsApi } from "#api";
import { LinkAssetsApiLive } from "#routes/linkAssets";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/org/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const orgAndMember = new definition.OrgAndMember({
    org: { id: seedIds.REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: seedIds.BRUNO_MEMBER_ID,
      role: "owner",
      userId: seedIds.BRUNO_USER_ID,
      organizationId: seedIds.REINTERSECT_ORG_ID,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: { userId: seedIds.BRUNO_USER_ID, activeOrganizationId: seedIds.REINTERSECT_ORG_ID },
    user: { id: seedIds.BRUNO_USER_ID, email: "bruno@example.com" },
  });

  return {
    CurrentOrgAndMember: definition.CurrentOrgAndMember,
    OrgMiddlewareLive: TestLayer.succeed(
      definition.OrgMiddleware,
      TestEffect.succeed(orgAndMember),
    ),
  };
});

const LinkAssetsTestApi = HttpApi.make("Api").add(LinkAssetsApi);

interface PresignCall {
  readonly key: string;
  readonly cdn?: string;
}

interface CreateWebPageOptions {
  readonly imageTransformedAt: Date | null;
  readonly gatedFor?: string;
}

const makeLinkAssetsClient = Effect.gen(function* () {
  const s3 = yield* S3Service;
  const calls = yield* Ref.make<ReadonlyArray<PresignCall>>(Array.empty());
  const services = yield* Effect.context<PrismaService>();

  const context = Context.add(services, S3Service, {
    ...s3,
    getFile: ({ key, cdn }) =>
      Ref.update(calls, Array.append<PresignCall>({ key: key ?? "", cdn })).pipe(
        Effect.as(`https://storage.test/${cdn}/${key}`),
      ),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(LinkAssetsTestApi).pipe(
      Layer.provide(LinkAssetsApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            context as Context.Context<Layer.Layer.Context<typeof LinkAssetsApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    calls: Ref.get(calls),
    get: (path: string) =>
      Effect.promise(() =>
        handler(new Request(`http://localhost${path}`, { redirect: "manual" }), Context.empty()),
      ),
  };
});

const createWebPage = Effect.fn("test.createWebPage")(function* ({
  imageTransformedAt,
  gatedFor,
}: CreateWebPageOptions) {
  const db = yield* PrismaService;
  const url = `https://example.com/${createId()}`;

  const webPage = yield* db.webPage.create({
    data: {
      normalizedUrl: url,
      url,
      imageKey: `web/pages/${createId()}/0123456789abcdef`,
      imageWidth: 1200,
      imageHeight: 630,
      imageTransformedAt,
    },
  });

  if (gatedFor !== undefined) {
    yield* db.connectorResource.create({
      data: {
        organizationId: gatedFor,
        provider: "Web",
        externalRef: `web:${url}`,
        url,
        title: "Example",
        description: "",
        details: {},
        webPageId: webPage.id,
      },
    });
  }

  return { id: webPage.id, imageKey: webPage.imageKey ?? "" };
});

describe("link image route", () => {
  it.scoped(
    "presigns the clamped rung for a page the workspace has linked",
    Effect.fn(
      function* () {
        const client = yield* makeLinkAssetsClient;

        const page = yield* createWebPage({
          imageTransformedAt: new Date(),
          gatedFor: REINTERSECT_ORG_ID,
        });
        const response = yield* client.get(`/link/image/${page.id}?w=1024&f=webp`);
        const variantKey = `${page.imageKey}__v/w768.webp`;

        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(
          `https://storage.test/aphrodite/${variantKey}`,
        );
        expect(response.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
        expect(yield* client.calls).toEqual([{ key: variantKey, cdn: "aphrodite" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "returns not found for a page only another workspace has linked",
    Effect.fn(
      function* () {
        const client = yield* makeLinkAssetsClient;

        const foreign = yield* createWebPage({
          imageTransformedAt: new Date(),
          gatedFor: SANDBOX_ORG_ID,
        });
        const unlinked = yield* createWebPage({ imageTransformedAt: new Date() });
        const foreignResponse = yield* client.get(`/link/image/${foreign.id}?w=768&f=webp`);
        const unlinkedResponse = yield* client.get(`/link/image/${unlinked.id}`);

        expect(foreignResponse.status).toBe(404);
        expect(unlinkedResponse.status).toBe(404);
        expect(yield* client.calls).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "serves the pending original uncached while the ladder is unstamped",
    Effect.fn(
      function* () {
        const client = yield* makeLinkAssetsClient;

        const page = yield* createWebPage({
          imageTransformedAt: null,
          gatedFor: REINTERSECT_ORG_ID,
        });
        const json = yield* client.get(`/link/image/${page.id}?w=768&f=avif&redirect=false`);
        const body = yield* Effect.promise(() => json.json());
        const redirect = yield* client.get(`/link/image/${page.id}?w=768&f=avif`);

        expect(json.status).toBe(200);
        expect(json.headers.get("cache-control")).toBe("no-store");
        expect(body).toEqual({
          url: `https://storage.test/aphrodite/${page.imageKey}`,
          pending: true,
        });
        expect(redirect.status).toBe(302);
        expect(redirect.headers.get("cache-control")).toBe("private, no-store");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("link favicon route", () => {
  it.scoped(
    "presigns the webp rung for any signed-in member without a workspace gate",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const client = yield* makeLinkAssetsClient;
        const iconKey = `web/favicons/${createId()}/0123456789abcdef`;

        const favicon = yield* db.webFavicon.create({
          data: {
            host: `${createId()}.example.com`,
            iconKey,
            width: 180,
            height: 180,
            transformedAt: new Date(),
          },
        });
        const response = yield* client.get(
          `/link/favicon/${favicon.id}?w=48&f=avif&redirect=false`,
        );
        const body = yield* Effect.promise(() => response.json());

        expect(response.status).toBe(200);
        expect(body).toEqual({
          url: `https://storage.test/aphrodite/${iconKey}__v/w32.webp`,
          pending: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "returns not found for an unknown or iconless favicon",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const client = yield* makeLinkAssetsClient;

        const iconless = yield* db.webFavicon.create({
          data: { host: `${createId()}.example.com` },
        });
        const missing = yield* client.get(`/link/favicon/${createId()}`);
        const empty = yield* client.get(`/link/favicon/${iconless.id}`);

        expect(missing.status).toBe(404);
        expect(empty.status).toBe(404);
        expect(yield* client.calls).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
