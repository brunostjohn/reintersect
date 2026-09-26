import type { BackgroundJobs } from "@reintersect/background-jobs";
import type { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { PosthogTest, S3Test } from "@reintersect/effect/test";
import { Array, Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { CustomEmojiApi } from "#api";
import { CustomEmojiApiLive } from "#routes/customEmoji";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/paid/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const paid = new definition.Paid({
    paid: true,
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
    CurrentPaid: definition.CurrentPaid,
    PaidMiddlewareLive: TestLayer.succeed(definition.PaidMiddleware, TestEffect.succeed(paid)),
  };
});

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CustomEmojiTestApi = HttpApi.make("Api").add(CustomEmojiApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const uniqueName = () => `emoji_${createId().slice(0, 12)}`;

interface UploadOptions {
  readonly name: string;
  readonly teamId?: string;
  readonly meaning?: string;
  readonly bytes?: Uint8Array;
  readonly type?: string;
}

const makeCustomEmojiClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | BackgroundJobs | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(CustomEmojiTestApi).pipe(
      Layer.provide(CustomEmojiApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof CustomEmojiApiLive>>,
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
    upload: ({ name, teamId, meaning, bytes = PNG_BYTES, type = "image/png" }: UploadOptions) => {
      const form = new FormData();
      form.set("name", name);
      form.set("file", new Blob([new Uint8Array(bytes)], { type }), "emoji.png");
      if (teamId !== undefined) form.set("teamId", teamId);
      if (meaning !== undefined) form.set("meaning", meaning);

      return Effect.promise(async () => {
        const response = await handler(
          new Request("http://localhost/custom-emoji", { method: "POST", body: form }),
          Context.empty(),
        );

        return { status: response.status, body: await response.json() };
      });
    },
  };
});

const createCircle = Effect.fn("test.createCircle")(function* (memberIds: readonly string[]) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.team.create({
    data: {
      id,
      name: "Emoji circle",
      emoji: "🙂",
      slug: `emoji-circle-${id}`,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: Array.map(memberIds, (memberId) => ({ memberId, role: "member" as const })),
      },
    },
  });

  return id;
});

describe("custom emoji upload route", () => {
  it.scoped(
    "rejects a name outside the allowed format",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;

      const response = yield* client.upload({ name: "no spaces!" });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        _tag: "CustomEmojiNameInvalidError",
        reason: "format",
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rejects a name that belongs to a standard emoji",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;

      const response = yield* client.upload({ name: "smile" });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        _tag: "CustomEmojiNameInvalidError",
        reason: "reserved",
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "hides a circle the member does not belong to",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const s3 = yield* S3Test;

      const teamId = yield* createCircle([]);
      const response = yield* client.upload({ name: uniqueName(), teamId });

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ _tag: "NotFoundError" });
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rejects an image type the transform pipeline cannot render",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;

      const response = yield* client.upload({ name: uniqueName(), type: "image/svg+xml" });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ _tag: "BadRequestError" });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rejects an image over the size limit",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;

      const response = yield* client.upload({
        name: uniqueName(),
        bytes: new Uint8Array(CUSTOM_EMOJI_MAX_BYTES + 1),
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        _tag: "BadRequestError",
        message: "Emoji images must be 2 MB or smaller",
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rejects a meaning longer than one short line",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const s3 = yield* S3Test;

      const response = yield* client.upload({ name: uniqueName(), meaning: "a".repeat(121) });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        _tag: "BadRequestError",
        message: "Keep the meaning to one line under 120 characters",
      });
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "stores a trimmed meaning and treats a blank one as none",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const withMeaning = yield* client.upload({
        name: uniqueName(),
        meaning: "  Shipped and celebrating  ",
      });
      const blankMeaning = yield* client.upload({ name: uniqueName(), meaning: "   " });
      const { id: meaningId } = withMeaning.body as { readonly id: string };
      const { id: blankId } = blankMeaning.body as { readonly id: string };
      const meaningRow = yield* db.customEmoji
        .findUnique({ where: { id: meaningId } })
        .pipe(Effect.andThen(Option.fromNullable));
      const blankRow = yield* db.customEmoji
        .findUnique({ where: { id: blankId } })
        .pipe(Effect.andThen(Option.fromNullable));
      const captures = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "custom_emoji_added",
      );

      expect(withMeaning.status).toBe(200);
      expect(blankMeaning.status).toBe(200);
      expect(meaningRow.meaning).toBe("Shipped and celebrating");
      expect(blankRow.meaning).toBeNull();
      expect(Array.map(captures, ({ properties }) => properties?.has_meaning)).toEqual([
        true,
        false,
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a name another active emoji holds",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const name = uniqueName();
      yield* db.customEmoji.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          name,
          activeName: name,
          image: `customEmoji/${createId()}/existing.png`,
        },
      });
      const response = yield* client.upload({ name: `  ${name.toUpperCase()} ` });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ _tag: "CustomEmojiNameTakenError" });
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a name another emoji holds as an alias",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const holderName = uniqueName();
      const aliasName = uniqueName();
      const holder = yield* db.customEmoji.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          name: holderName,
          activeName: holderName,
          image: `customEmoji/${createId()}/existing.png`,
        },
      });
      yield* db.customEmojiAlias.create({
        data: { organizationId: REINTERSECT_ORG_ID, customEmojiId: holder.id, name: aliasName },
      });
      const response = yield* client.upload({ name: aliasName });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ _tag: "CustomEmojiNameTakenError" });
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "stores a workspace emoji, uploads it and schedules its transform",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const db = yield* PrismaService;
      const s3 = yield* S3Test;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const name = uniqueName();
      const response = yield* client.upload({ name });
      const { id } = response.body as { readonly id: string };
      const row = yield* db.customEmoji
        .findUnique({ where: { id } })
        .pipe(Effect.andThen(Option.fromNullable));
      const uploads = yield* s3.getUploadedFiles;
      const transforms = Array.filter(
        yield* jobs.getScheduledJobs,
        (job) => job.jobId === "transform-image",
      );
      const captures = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "custom_emoji_added",
      );

      expect(response.status).toBe(200);
      expect(row).toMatchObject({
        organizationId: REINTERSECT_ORG_ID,
        teamId: null,
        addedByMemberId: BRUNO_MEMBER_ID,
        name,
        activeName: name,
        meaning: null,
      });
      expect(row.image.startsWith(`customEmoji/${id}/`)).toBe(true);
      expect(uploads).toMatchObject([
        { bucket: "apollo", key: row.image, contentType: "image/png" },
      ]);
      expect(transforms).toMatchObject([{ payload: { target: { _tag: "emoji", id } } }]);
      expect(captures).toHaveLength(1);
      expect(captures[0]?.properties).toMatchObject({
        custom_emoji_id: id,
        scope: "workspace",
        mime_type: "image/png",
        has_meaning: false,
      });
      expect(captures[0]?.properties).not.toHaveProperty("target_circle_id");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "scopes an emoji to a circle the member belongs to",
    Effect.fn(function* () {
      const client = yield* makeCustomEmojiClient;
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const teamId = yield* createCircle([BRUNO_MEMBER_ID]);
      const response = yield* client.upload({ name: uniqueName(), teamId });
      const { id } = response.body as { readonly id: string };
      const row = yield* db.customEmoji
        .findUnique({ where: { id } })
        .pipe(Effect.andThen(Option.fromNullable));
      const captures = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "custom_emoji_added",
      );

      expect(response.status).toBe(200);
      expect(row.teamId).toBe(teamId);
      expect(captures[0]?.properties).toMatchObject({
        custom_emoji_id: id,
        scope: "circle",
        target_circle_id: teamId,
        circle_id: teamId,
      });
    }, Effect.provide(createTestLayer())),
  );
});
