import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { AppRuntime } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, S3Test } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { recordingCloudflare } from "#apps/runtime/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { AppIconRejectedError, AppIconSetInCodeError } from "./errors";
import { AppsRPCLive } from "./handlers";
import { AppsRPC } from "./rpc";
import {
  actingAs,
  MEMBER,
  OWNER,
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
  seedRegistryApp,
} from "./testFixtures";

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const IconTestLayer = AppRuntime.DefaultWithoutDependencies.pipe(
  Layer.provide(Layer.merge(recordingCloudflare([]), AppSecretsEncryptionTestLayer)),
  Layer.provideMerge(Layer.merge(RegistryTestLayer, RegistryRpcServicesTestLayer)),
);

const setIcon = AppsRPC.accessHandler("SetAppIcon").pipe(Effect.provide(AppsRPCLive));

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const scheduledTransforms = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    jobs.filter(({ jobId }) => jobId === "transform-image").map(({ payload }) => payload),
  ),
);

describe("AppsRPC SetAppIcon", () => {
  it.effect("stores an uploaded icon, replaces it and removes it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const app = yield* seedRegistryApp();
      const set = yield* setIcon.pipe(Effect.provide(actingAs(OWNER)));

      const first = yield* set(
        { appId: app.id, icon: { contentType: "image/png", bytes: PNG } },
        Headers.empty,
      );
      const second = yield* set(
        { appId: app.id, icon: { contentType: "image/png", bytes: PNG } },
        Headers.empty,
      );
      const removed = yield* set({ appId: app.id, icon: null }, Headers.empty);
      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { iconAssetId: true },
      });
      const uploaded = yield* s3.getUploadedFiles;
      const deleted = yield* s3.getDeletedFiles;

      expect(first.iconAssetId).toMatch(new RegExp(`^appIcons/${app.id}/.+\\.png$`));
      expect(second.iconAssetId).not.toBe(first.iconAssetId);
      expect(removed.iconAssetId).toBeNull();
      expect(stored.iconAssetId).toBeNull();
      expect(uploaded.map(({ key, bucket }) => [key, bucket])).toEqual([
        [first.iconAssetId, "apollo"],
        [second.iconAssetId, "apollo"],
      ]);
      expect(deleted).toEqual([
        { key: first.iconAssetId, bucket: "apollo" },
        { key: second.iconAssetId, bucket: "apollo" },
      ]);
      expect(yield* scheduledTransforms).toMatchObject([
        { target: { _tag: "app", id: app.id } },
        { target: { _tag: "app", id: app.id, previousImageKey: first.iconAssetId } },
      ]);
    }).pipe(Effect.provide(IconTestLayer)),
  );

  it.effect("clears the rendered icon stamp when Settings replaces the icon", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const app = yield* seedRegistryApp();
      const set = yield* setIcon.pipe(Effect.provide(actingAs(OWNER)));

      yield* db.app.update({
        where: { id: app.id },
        data: { iconAssetId: `appIcons/${app.id}/old.png`, iconTransformedAt: new Date(0) },
      });

      const replaced = yield* set(
        { appId: app.id, icon: { contentType: "image/png", bytes: PNG } },
        Headers.empty,
      );
      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { iconAssetId: true, iconTransformedAt: true },
      });

      expect(stored).toEqual({ iconAssetId: replaced.iconAssetId, iconTransformedAt: null });
    }).pipe(Effect.provide(IconTestLayer)),
  );

  it.effect("refuses files that are not raster images and members who cannot manage the app", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const owner = yield* setIcon.pipe(Effect.provide(actingAs(OWNER)));
      const member = yield* setIcon.pipe(Effect.provide(actingAs(MEMBER)));

      const svg = yield* Effect.exit(
        owner({ appId: app.id, icon: { contentType: "image/svg+xml", bytes: PNG } }, Headers.empty),
      );
      const refused = yield* Effect.exit(member({ appId: app.id, icon: null }, Headers.empty));

      expect(svg).toStrictEqual(Exit.fail(new AppIconRejectedError()));
      expect(refused).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
    }).pipe(Effect.provide(IconTestLayer)),
  );

  it.effect(
    "leaves the icon to the code while the live version sets it, and keeps code icons",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const s3 = yield* S3Test;

        const app = yield* seedRegistryApp();
        const codeIcon = `appIcons/${app.id}/code/${"c".repeat(64)}.png`;
        const set = yield* setIcon.pipe(Effect.provide(actingAs(OWNER)));

        yield* db.app.update({
          where: { id: app.id },
          data: { iconAssetId: codeIcon, iconSetInCode: true },
        });

        const refused = yield* Effect.exit(
          set({ appId: app.id, icon: { contentType: "image/png", bytes: PNG } }, Headers.empty),
        );

        yield* db.app.update({ where: { id: app.id }, data: { iconSetInCode: false } });

        const replaced = yield* set(
          { appId: app.id, icon: { contentType: "image/png", bytes: PNG } },
          Headers.empty,
        );

        expect(refused).toStrictEqual(Exit.fail(new AppIconSetInCodeError({ appId: app.id })));
        expect(yield* scheduledTransforms).toMatchObject([
          { target: { _tag: "app", id: app.id, previousImageKey: codeIcon } },
        ]);
        expect(replaced.iconAssetId).not.toBe(codeIcon);
        expect(yield* s3.getUploadedFiles).toHaveLength(1);
        expect(yield* s3.getDeletedFiles).toEqual([]);
      }).pipe(Effect.provide(IconTestLayer)),
  );
});
