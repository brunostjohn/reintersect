import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { cdnPrefixesForStage, LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { AddJobError } from "#exports/errors/index";
import { type TransformTarget, transformTargetId } from "#exports/transformImage";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { ReconcileImageTransforms, reconcileImageTransformsPass } from "./reconcileImageTransforms";

const OLDEST = new Date("2000-01-01T00:00:00.000Z");
const STAGING_CONFIG = ConfigProvider.fromMap(new Map([["APP_STAGE", "staging"]]));

interface ScheduledTransform {
  readonly imageKey?: string;
  readonly target: TransformTarget;
}

const makeScheduler = Effect.gen(function* () {
  const scheduled = yield* Ref.make<ReadonlyArray<ScheduledTransform>>([]);
  const layer = Layer.succeed(ImageTransformScheduler, {
    scheduleTransform: (target, imageKey) =>
      Ref.update(scheduled, (current) => [...current, { imageKey, target }]),
  });

  return { layer, scheduled: Ref.get(scheduled) };
});

const makePrisma = () => {
  const findFiles = vi.fn(() => Effect.succeed([{ id: "file-1" }, { id: "file-2" }]));
  const findOrgs = vi.fn(() => Effect.succeed([{ id: "org-1", logo: "logos/org-1.png" }]));
  const findTeams = vi.fn(() => Effect.succeed([{ id: "team-1", image: "banners/team-1.png" }]));
  const findUsers = vi.fn(() => Effect.succeed([{ id: "user-1", image: "avatars/user-1.png" }]));
  const layer = Layer.succeed(PrismaService, {
    fileUpload: { findMany: findFiles },
    organization: { findMany: findOrgs },
    team: { findMany: findTeams },
    user: { findMany: findUsers },
  } as never);

  return { findFiles, findOrgs, findTeams, findUsers, layer };
};

describe("ReconcileImageTransforms", () => {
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
      ]);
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
    }),
  );

  it.effect("drains by id keyset and advances the cursor past each scheduled page", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const scheduler = yield* makeScheduler;

      const pass = yield* reconcileImageTransformsPass(Option.some({ files: "file-0" })).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
      );

      expect(pass.counts).toEqual({ files: 2, orgs: 1, teams: 1, users: 1 });
      expect(pass.cursor).toEqual({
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

      yield* ReconcileImageTransforms.run({ drain: true }, Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, scheduler.layer)),
      );

      expect((yield* scheduler.scheduled).map(({ target }) => target)).toEqual([
        { _tag: "file", fileUploadId: "file-1" },
        { _tag: "user", id: "user-1" },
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
    }),
  );

  it.effect("fails the run when a transform cannot be enqueued", () =>
    Effect.gen(function* () {
      const prisma = makePrisma();
      const failing = Layer.succeed(ImageTransformScheduler, {
        scheduleTransform: () =>
          Effect.fail(new AddJobError({ jobId: "transform-image", originalError: Option.none() })),
      });

      const error = yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
        Effect.provide(Layer.merge(prisma.layer, failing)),
        Effect.flip,
      );

      expect(error).toMatchObject({ _tag: "AddJobError" });
    }),
  );

  it.effect("selects only stale raster uploads and internal entity images from the database", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduler = yield* makeScheduler;

      const seedFile = (mimeType: string, transformRevision: number) =>
        db.fileUpload
          .create({
            data: {
              bucket: "aphrodite",
              createdAt: OLDEST,
              fileName: "upload",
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

      const staleRaster = yield* seedFile("IMAGE/PNG", 0);
      const currentRaster = yield* seedFile("image/webp", LADDER_REVISION);
      const document = yield* seedFile("application/pdf", 0);
      const storedAvatar = yield* seedUser("avatars/stored.png");
      const cdnAvatar = yield* seedUser(`${cdnPrefixesForStage("staging")[0]}avatars/cdn.png`);
      const externalAvatar = yield* seedUser("https://images.example.test/avatar.png");

      yield* ReconcileImageTransforms.run({ drain: false }, Option.none()).pipe(
        Effect.provide(scheduler.layer),
        Effect.withConfigProvider(STAGING_CONFIG),
      );

      const targetIds = (yield* scheduler.scheduled).map(({ target }) => transformTargetId(target));

      expect(targetIds).toEqual(expect.arrayContaining([staleRaster, storedAvatar, cdnAvatar]));
      expect(targetIds).not.toContain(currentRaster);
      expect(targetIds).not.toContain(document);
      expect(targetIds).not.toContain(externalAvatar);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
