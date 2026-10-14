import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_USER_ID, FABIA_MEMBER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { S3Service } from "@reintersect/effect/services";
import { Array, Context, Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { AssetApi } from "#api";
import { AssetApiLive } from "#routes/asset";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/org/definition");
  const paid = await import("#middleware/paid/definition");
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
    CurrentPaid: paid.CurrentPaid,
    OrgMiddlewareLive: TestLayer.succeed(
      definition.OrgMiddleware,
      TestEffect.succeed(orgAndMember),
    ),
  };
});

const MemberBannerTestApi = HttpApi.make("Api").add(AssetApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const makeBannerClient = Effect.gen(function* () {
  const s3 = yield* S3Service;
  const presigned = yield* Ref.make<ReadonlyArray<string>>(Array.empty());
  const services = yield* Effect.context<PrismaService | RateLimiter.RateLimiter>();

  const context = Context.add(services, S3Service, {
    ...s3,
    getFile: ({ key, cdn }) =>
      Ref.update(presigned, Array.append(key ?? "")).pipe(
        Effect.as(`https://storage.test/${cdn}/${key}`),
      ),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(MemberBannerTestApi).pipe(
      Layer.provide(AssetApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            context as Context.Context<Layer.Layer.Context<typeof AssetApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    presigned: Ref.get(presigned),
    get: (path: string) =>
      Effect.promise(() =>
        handler(new Request(`http://localhost${path}`, { redirect: "manual" }), Context.empty()),
      ),
  };
});

describe("member banner asset route", () => {
  it.scoped(
    "redirects a teammate's banner for a viewer in the same workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeBannerClient;

      const key = `${FABIA_MEMBER_ID}/profile-banner/one`;

      yield* db.memberProfile.create({
        data: { memberId: FABIA_MEMBER_ID, bannerImage: key, bannerAccent: "#773aed" },
      });

      const response = yield* client.get(`/asset/member-banner/${key}`);

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`https://storage.test/aphrodite/${key}`);
      expect(yield* client.presigned).toEqual([key]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a banner that belongs to a member of another workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeBannerClient;

      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      const key = `${sandboxMember.id}/profile-banner/elsewhere`;

      yield* db.memberProfile.create({
        data: { memberId: sandboxMember.id, bannerImage: key, bannerAccent: "#773aed" },
      });

      const response = yield* client.get(`/asset/member-banner/${key}`);

      expect(response.status).toBe(404);
      expect(yield* client.presigned).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a deactivated member's banner and an unknown key",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeBannerClient;

      const key = `${FABIA_MEMBER_ID}/profile-banner/gone`;

      yield* db.memberProfile.create({ data: { memberId: FABIA_MEMBER_ID, bannerImage: key } });
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      expect((yield* client.get(`/asset/member-banner/${key}`)).status).toBe(404);
      expect((yield* client.get("/asset/member-banner/nobody/profile-banner/x")).status).toBe(404);
      expect(yield* client.presigned).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );
});
