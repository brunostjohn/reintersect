import type { BackgroundJobs } from "@reintersect/background-jobs";
import type { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { S3Test } from "@reintersect/effect/test";
import { Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { FileApi } from "#api";
import { FileApiLive } from "#routes/files";

vi.mock("#middleware/index", async () => {
  const auth = await import("#middleware/auth/definition");
  const org = await import("#middleware/org/definition");
  const paid = await import("#middleware/paid/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const identity = {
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
  };

  return {
    CurrentSessionAndUser: auth.CurrentSessionAndUser,
    CurrentOrgAndMember: org.CurrentOrgAndMember,
    CurrentPaid: paid.CurrentPaid,
    AuthMiddlewareLive: TestLayer.succeed(
      auth.AuthMiddleware,
      TestEffect.succeed(new auth.SessionAndUser(identity)),
    ),
    OrgMiddlewareLive: TestLayer.succeed(
      org.OrgMiddleware,
      TestEffect.succeed(new org.OrgAndMember(identity)),
    ),
    PaidMiddlewareLive: TestLayer.succeed(
      paid.PaidMiddleware,
      TestEffect.succeed(new paid.Paid({ ...identity, paid: true })),
    ),
  };
});

const FileTestApi = HttpApi.make("Api").add(FileApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

interface UploadOptions {
  readonly fileName: string;
  readonly type: string;
  readonly contents: string;
}

const makeFilesClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | BackgroundJobs | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(FileTestApi).pipe(
      Layer.provide(FileApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof FileApiLive>>,
          ),
          HttpServer.layerContext,
          NodeContext.layer,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    upload: ({ fileName, type, contents }: UploadOptions) => {
      const form = new FormData();
      form.set("file", new Blob([contents], { type }), fileName);

      return Effect.promise(async () => {
        const response = await handler(
          new Request("http://localhost/files/upload", { method: "POST", body: form }),
          Context.empty(),
        );

        return { status: response.status, body: await response.json() };
      });
    },
  };
});

describe("file upload route", () => {
  it.scoped(
    "stores a JSON file part as a file and keeps its content type",
    Effect.fn(function* () {
      const client = yield* makeFilesClient;
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const response = yield* client.upload({
        fileName: "probe.json",
        type: "application/json",
        contents: '{"a":1}',
      });
      const { id } = response.body as { readonly id: string };
      const row = yield* db.fileUpload
        .findUnique({ where: { id } })
        .pipe(Effect.andThen(Option.fromNullable));
      const uploads = yield* s3.getUploadedFiles;

      expect(response.status).toBe(200);
      expect(row).toMatchObject({
        memberId: BRUNO_MEMBER_ID,
        fileName: "probe.json",
        mimeType: "application/json",
        fileSize: 7,
        status: "Uploaded",
      });
      expect(uploads).toMatchObject([{ key: row.objectUrl }]);
    }, Effect.provide(createTestLayer())),
  );
});
