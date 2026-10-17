import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { cdnPrefixesForStage, LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { AddJobError } from "#exports/errors/index";
import { type TransformTarget, transformTargetId } from "#exports/transformImage";
import {
  CustomEmojiCaptionScheduler,
  type ScheduleCustomEmojiCaptionOptions,
} from "#services/customEmojiCaptionScheduling";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { ReconcileImageTransforms, reconcileImageTransformsPass } from "./reconcileImageTransforms";

const OLDEST = new Date("2000-01-01T00:00:00.000Z");
const STAGING_CONFIG = ConfigProvider.fromMap(new Map([["APP_STAGE", "staging"]]));

interface ScheduledTransform {
  readonly imageKey?: string;
  readonly target: TransformTarget;
}

const makeCaptionScheduler = Effect.gen(function* () {
  const captions = yield* Ref.make<ReadonlyArray<ScheduleCustomEmojiCaptionOptions>>([]);
  const layer = Layer.succeed(CustomEmojiCaptionScheduler, {
    scheduleCaption: (options) => Ref.update(captions, (current) => [...current, options]),
  });

  return { captions: Ref.get(captions), layer };
});

const makeScheduler = Effect.gen(function* () {
  const scheduled = yield* Ref.make<ReadonlyArray<ScheduledTransform>>([]);
  const captionScheduler = yield* makeCaptionScheduler;
  const layer = Layer.succeed(ImageTransformScheduler, {
    scheduleTransform: (target, imageKey) =>
      Ref.update(scheduled, (current) => [...current, { imageKey, target }]),
  }).pipe(Layer.merge(captionScheduler.layer));

  return { captions: captionScheduler.captions, layer, scheduled: Ref.get(scheduled) };
});

interface CustomEmojiFindManyArgs {
  readonly where: object;
}

const makePrisma = () => {
  const findMemberBanners = vi.fn(() =>
    Effect.succeed<ReadonlyArray<{ readonly memberId: string; readonly bannerImage: string }>>([]),
  );
  const findAppStreams = vi.fn(() =>
    Effect.succeed<ReadonlyArray<{ readonly id: string; readonly avatarKey: string }>>([]),
  );
  const findApps = vi.fn(() =>
    Effect.succeed<ReadonlyArray<{ readonly id: string; readonly iconAssetId: string }>>([]),
  );
  const findFiles = vi.fn(() => Effect.succeed([{ id: "file-1" }, { id: "file-2" }]));
  const findOrgs = vi.fn(() => Effect.succeed([{ id: "org-1", logo: "logos/org-1.png" }]));
  const findTeams = vi.fn(() => Effect.succeed([{ id: "team-1", image: "banners/team-1.png" }]));
  const findUsers = vi.fn(() => Effect.succeed([{ id: "user-1", image: "avatars/user-1.png" }]));
  const findEmojis = vi.fn((_args: CustomEmojiFindManyArgs) =>
    Effect.succeed([{ id: "emoji-1", image: "customEmoji/emoji-1/abc.png" }]),
  );
  const findUncaptioned = vi.fn((_args: CustomEmojiFindManyArgs) =>
    Effect.succeed([{ id: "emoji-9", image: "customEmoji/emoji-9/def.png" }]),
  );
  const layer = Layer.succeed(PrismaService, {
    customEmoji: {
      findMany: (args: CustomEmojiFindManyArgs) =>
        "captionedAt" in args.where ? findUncaptioned(args) : findEmojis(args),
    },
    fileUpload: { findMany: findFiles },
    memberProfile: { findMany: findMemberBanners },
    appStream: { findMany: findAppStreams },
    app: { findMany: findApps },
    organization: { findMany: findOrgs },
    team: { findMany: findTeams },
    user: { findMany: findUsers },
  } as never);

  return {
    findApps,
    findAppStreams,
    findMemberBanners,
    findEmojis,
    findFiles,
    findOrgs,
    findTeams,
    findUncaptioned,
    findUsers,
    layer,
  };
};

describe("ReconcileImageTransforms", () => {
  it.effect("schedules member banners and custom app stream avatars with keyset cursors", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      prisma.findMemberBanners.mockReturnValue(
        Effect.succeed([{ memberId: "member-1", bannerImage: "member-1/profile-banner/image" }]),
      );
      prisma.findAppStreams.mockReturnValue(
        Effect.succeed([{ id: "stream-1", avatarKey: "team-1/app-stream/stream-1/image.png" }]),
      );

      const pass = yield* reconcileImageTransformsPass(
        Option.some({ memberBanners: "member-0", appStreams: "stream-0" }),
      ).pipe(Effect.provide(Layer.merge(prisma.layer, scheduler.layer)));

      expect(yield* scheduler.scheduled).toEqual(
        expect.arrayContaining([
          {
            imageKey: "member-1/profile-banner/image",
            target: { _tag: "member-banner", id: "member-1" },
          },
          {
            imageKey: "team-1/app-stream/stream-1/image.png",
            target: { _tag: "app-stream", id: "stream-1" },
          },
        ]),
      );
      expect(pass.cursor).toMatchObject({ memberBanners: "member-1", appStreams: "stream-1" });
      expect(pass.counts).toMatchObject({ memberBanners: 1, appStreams: 1 });
      expect(prisma.findMemberBanners).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            memberId: { gt: "member-0" },
            bannerTransformedAt: null,
            bannerImage: { not: null },
          }),
          orderBy: { memberId: "asc" },
        }),
      );
      expect(prisma.findAppStreams).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { gt: "stream-0" },
            avatarTransformedAt: null,
            avatarKey: { not: null },
          }),
        }),
      );
    }),
  );

  it.effect("schedules unstamped app icons with the icon key and an id keyset cursor", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;
      const icon = `appIcons/app-1/code/${"a".repeat(64)}.png`;

      prisma.findApps.mockReturnValue(Effect.succeed([{ id: "app-1", iconAssetId: icon }]));

      const pass = yield* reconcileImageTransformsPass(Option.some({ apps: "app-0" })).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
        Effect.withConfigProvider(STAGING_CONFIG),
      );

      expect(yield* scheduler.scheduled).toContainEqual({
        imageKey: icon,
        target: { _tag: "app", id: "app-1" },
      });
      expect(pass.cursor).toMatchObject({ apps: "app-1" });
      expect(pass.counts).toMatchObject({ apps: 1 });
      expect(prisma.findApps).toHaveBeenCalledWith({
        where: {
          id: { gt: "app-0" },
          iconTransformedAt: null,
          iconAssetId: { not: null },
          OR: [
            { iconAssetId: { not: { startsWith: "http" } } },
            ...cdnPrefixesForStage("staging").map((prefix) => ({
              iconAssetId: { startsWith: prefix },
            })),
          ],
        },
        orderBy: { id: "asc" },
        select: { id: true, iconAssetId: true },
        take: 500,
      });
    }),
  );

  it.effect("schedules every unreconciled file and unstamped entity image", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
        Effect.withConfigProvider(STAGING_CONFIG),
      );

      expect(yield* scheduler.scheduled).toEqual([
        { imageKey: undefined, target: { _tag: "file", fileUploadId: "file-1" } },
        { imageKey: undefined, target: { _tag: "file", fileUploadId: "file-2" } },
        { imageKey: "logos/org-1.png", target: { _tag: "org", id: "org-1" } },
        { imageKey: "banners/team-1.png", target: { _tag: "team", id: "team-1" } },
        { imageKey: "avatars/user-1.png", target: { _tag: "user", id: "user-1" } },
        { imageKey: "customEmoji/emoji-1/abc.png", target: { _tag: "emoji", id: "emoji-1" } },
      ]);
      expect(yield* scheduler.captions).toEqual([
        { id: "emoji-9", image: "customEmoji/emoji-9/def.png" },
      ]);
      expect(prisma.findUncaptioned).toHaveBeenCalledWith({
        where: { imageTransformedAt: { not: null }, captionedAt: null, deletedAt: null },
        orderBy: { createdAt: "asc" },
        select: { id: true, image: true },
        take: 500,
      });
      expect(prisma.findFiles).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { updatedAt: "asc" },
          take: 500,
          where: expect.objectContaining({
            status: "Uploaded",
            transformRevision: { lt: LADDER_REVISION },
          }),
        }),
      );
      expect(prisma.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 500,
          where: expect.objectContaining({
            imageTransformedAt: null,
            OR: [
              { image: { not: { startsWith: "http" } } },
              ...cdnPrefixesForStage("staging").map((prefix) => ({
                image: { startsWith: prefix },
              })),
            ],
          }),
        }),
      );
      expect(prisma.findEmojis).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { createdAt: "asc" },
          select: { id: true, image: true },
          take: 500,
          where: {
            imageTransformedAt: null,
            OR: [
              { image: { not: { startsWith: "http" } } },
              ...cdnPrefixesForStage("staging").map((prefix) => ({
                image: { startsWith: prefix },
              })),
            ],
          },
        }),
      );
    }),
  );

  it.effect("drains by id keyset and advances the cursor past each scheduled page", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      const pass = yield* reconcileImageTransformsPass(Option.some({ files: "file-0" })).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
      );

      expect(pass.counts).toEqual({
        memberBanners: 0,
        appStreams: 0,
        apps: 0,
        files: 2,
        orgs: 1,
        teams: 1,
        users: 1,
        customEmojis: 1,
        customEmojiCaptions: 1,
      });
      expect(pass.cursor).toEqual({
        customEmojiCaptions: "emoji-9",
        customEmojis: "emoji-1",
        files: "file-2",
        orgs: "org-1",
        teams: "team-1",
        users: "user-1",
      });
      expect(prisma.findFiles).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { id: "asc" },
          where: expect.objectContaining({ id: { gt: "file-0" } }),
        }),
      );
      expect(prisma.findUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { id: "asc" },
          where: expect.not.objectContaining({ id: expect.anything() }),
        }),
      );
      expect(prisma.findUncaptioned).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { id: "asc" },
          where: expect.not.objectContaining({ id: expect.anything() }),
        }),
      );
    }),
  );

  it.effect("schedules no captions while captioning is switched off", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      const pass = yield* reconcileImageTransformsPass(Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["ASSET_CAPTIONING_ENABLED", "false"]])),
        ),
      );

      expect(pass.counts.customEmojiCaptions).toBe(0);
      expect(prisma.findUncaptioned).not.toHaveBeenCalled();
      expect(yield* scheduler.captions).toEqual([]);
    }),
  );

  it.effect("drain runs keyset passes until a pass schedules nothing", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      prisma.findFiles.mockReturnValueOnce(Effect.succeed([{ id: "file-1" }]));
      prisma.findFiles.mockReturnValue(Effect.succeed([]));
      prisma.findOrgs.mockReturnValue(Effect.succeed([]));
      prisma.findTeams.mockReturnValue(Effect.succeed([]));
      prisma.findUsers.mockReturnValueOnce(
        Effect.succeed([{ id: "user-1", image: "avatars/user-1.png" }]),
      );
      prisma.findUsers.mockReturnValueOnce(
        Effect.succeed([{ id: "user-2", image: "avatars/user-2.png" }]),
      );
      prisma.findUsers.mockReturnValue(Effect.succeed([]));
      prisma.findEmojis.mockReturnValueOnce(
        Effect.succeed([{ id: "emoji-1", image: "customEmoji/emoji-1/abc.png" }]),
      );
      prisma.findEmojis.mockReturnValue(Effect.succeed([]));
      prisma.findUncaptioned.mockReturnValueOnce(
        Effect.succeed([{ id: "emoji-9", image: "customEmoji/emoji-9/def.png" }]),
      );
      prisma.findUncaptioned.mockReturnValue(Effect.succeed([]));

      yield* ReconcileImageTransforms.run({ drain: true }, Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
      );

      expect((yield* scheduler.scheduled).map(({ target }) => target)).toEqual([
        { _tag: "file", fileUploadId: "file-1" },
        { _tag: "user", id: "user-1" },
        { _tag: "emoji", id: "emoji-1" },
        { _tag: "user", id: "user-2" },
      ]);
      expect(prisma.findUsers).toHaveBeenCalledTimes(3);
      expect(prisma.findUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderBy: { id: "asc" },
          where: expect.objectContaining({ id: { gt: "user-2" } }),
        }),
      );
      expect(prisma.findFiles).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { gt: "file-1" } }) }),
      );
      expect(prisma.findEmojis).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderBy: { id: "asc" },
          where: expect.objectContaining({ id: { gt: "emoji-1" } }),
        }),
      );
      expect(yield* scheduler.captions).toEqual([
        { id: "emoji-9", image: "customEmoji/emoji-9/def.png" },
      ]);
      expect(prisma.findUncaptioned).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { gt: "emoji-9" } }) }),
      );
    }),
  );

  it.effect("fails the run when a transform cannot be enqueued", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const captionScheduler = yield* makeCaptionScheduler;
      const failing = Layer.succeed(ImageTransformScheduler, {
        scheduleTransform: () =>
          Effect.fail(new AddJobError({ jobId: "transform-image", originalError: Option.none() })),
      }).pipe(Layer.merge(captionScheduler.layer));

      const error = yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, failing)),
        Effect.flip,
      );

      expect(error).toMatchObject({ _tag: "AddJobError" });
    }),
  );

  it.effect(
    "selects only stale transformable uploads and internal entity images from the database",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduler = yield* makeScheduler;

        const seedFile = (mimeType: string, transformRevision: number, fileName = "upload") =>
          db.fileUpload
            .create({
              data: {
                bucket: "aphrodite",
                createdAt: OLDEST,
                fileName,
                fileSize: 10,
                memberId: BRUNO_MEMBER_ID,
                mimeType,
                objectUrl: `uploads/${createId()}`,
                status: "Uploaded",
                transformRevision,
              },
              select: { id: true },
            })
            .pipe(Effect.map(({ id }) => id));
        const seedUser = (image: string) =>
          db.user
            .create({
              data: {
                createdAt: OLDEST,
                email: `${createId()}@example.test`,
                emailVerified: true,
                image,
                name: "Reconcile",
              },
              select: { id: true },
            })
            .pipe(Effect.map(({ id }) => id));
        const seedEmoji = (image: string, deletedAt: Date | null, imageTransformedAt?: Date) =>
          db.customEmoji
            .create({
              data: {
                createdAt: OLDEST,
                deletedAt,
                image,
                imageTransformedAt,
                name: `reconcile_${createId().slice(0, 12)}`,
                organizationId: REINTERSECT_ORG_ID,
              },
              select: { id: true },
            })
            .pipe(Effect.map(({ id }) => id));

        const staleRaster = yield* seedFile("IMAGE/PNG", 0);
        const currentRaster = yield* seedFile("image/webp", LADDER_REVISION);
        const stalePdf = yield* seedFile("application/pdf", 0);
        const staleIwork = yield* seedFile("", 0, "Plan.pages");
        const document = yield* seedFile(
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          0,
        );
        const storedAvatar = yield* seedUser("avatars/stored.png");
        const cdnAvatar = yield* seedUser(`${cdnPrefixesForStage("staging")[0]}avatars/cdn.png`);
        const externalAvatar = yield* seedUser("https://images.example.test/avatar.png");
        const storedEmoji = yield* seedEmoji("customEmoji/stored/a.png", null);
        const deletedEmoji = yield* seedEmoji("customEmoji/deleted/a.png", OLDEST);
        const externalEmoji = yield* seedEmoji("https://images.example.test/emoji.png", null);
        const uncaptionedEmoji = yield* seedEmoji("customEmoji/uncaptioned/a.png", null, OLDEST);
        const removedUncaptionedEmoji = yield* seedEmoji(
          "customEmoji/removed-uncaptioned/a.png",
          OLDEST,
          OLDEST,
        );

        yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
          Effect.provide(scheduler.layer),
          Effect.withConfigProvider(STAGING_CONFIG),
        );

        const targetIds = (yield* scheduler.scheduled).map(({ target }) =>
          transformTargetId(target),
        );

        expect(targetIds).toEqual(
          expect.arrayContaining([
            staleRaster,
            stalePdf,
            staleIwork,
            storedAvatar,
            cdnAvatar,
            storedEmoji,
            deletedEmoji,
          ]),
        );
        expect(targetIds).not.toContain(currentRaster);
        expect(targetIds).not.toContain(document);
        expect(targetIds).not.toContain(externalAvatar);
        expect(targetIds).not.toContain(externalEmoji);
        expect(targetIds).not.toContain(uncaptionedEmoji);

        const captionIds = (yield* scheduler.captions).map(({ id }) => id);

        expect(captionIds).toContain(uncaptionedEmoji);
        expect(captionIds).not.toContain(removedUncaptionedEmoji);
        expect(captionIds).not.toContain(storedEmoji);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("selects stale video uploads only once their Mux asset is Ready", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduler = yield* makeScheduler;

      const seedVideo = (status: "Preparing" | "Ready", transformRevision: number) =>
        db.fileUpload
          .create({
            data: {
              bucket: "mux",
              createdAt: OLDEST,
              fileName: "clip.mp4",
              fileSize: 10,
              memberId: BRUNO_MEMBER_ID,
              mimeType: "video/mp4",
              objectUrl: `uploads/${createId()}`,
              status: "Uploaded",
              transformRevision,
              videoAsset: { create: { orgId: REINTERSECT_ORG_ID, status } },
            },
            select: { id: true },
          })
          .pipe(Effect.map(({ id }) => id));

      const ready = yield* seedVideo("Ready", 0);
      const preparing = yield* seedVideo("Preparing", 0);
      const current = yield* seedVideo("Ready", LADDER_REVISION);

      yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
        Effect.provide(scheduler.layer),
        Effect.withConfigProvider(STAGING_CONFIG),
      );

      const targetIds = (yield* scheduler.scheduled).map(({ target }) => transformTargetId(target));

      expect(targetIds).toContain(ready);
      expect(targetIds).not.toContain(preparing);
      expect(targetIds).not.toContain(current);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
