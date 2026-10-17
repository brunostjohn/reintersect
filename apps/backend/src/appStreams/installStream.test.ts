import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { ensureInstallAppStream } from "./installStream";

const STAMP = new Date("2026-10-16T00:00:00Z");
const STREAM = {
  id: "stream-1",
  avatarKey: "appIcons/app-1/old.png",
  avatarTransformedAt: STAMP,
};
const WHERE = { teamId_appInstallId: { teamId: "team-1", appInstallId: "install-1" } };

interface InstalledAppOptions {
  readonly name: string;
  readonly iconAssetId: string;
  readonly iconTransformedAt: Date | null;
}

const installedApp = ({ name, iconAssetId, iconTransformedAt }: InstalledAppOptions) => ({
  findUnique: () =>
    Effect.succeed({
      installedByMemberId: "member-1",
      app: { name, iconAssetId, iconTransformedAt },
    }),
});

describe("installed app avatar readiness", () => {
  it.effect("replaces the icon and copies the app icon's readiness in the same transaction", () =>
    Effect.gen(function* () {
      const icon = "appIcons/app-1/new.png";
      const updated = { ...STREAM, avatarKey: icon, avatarTransformedAt: null };
      const update = vi.fn(() => Effect.succeed(updated));
      const upsert = vi.fn();
      const transaction = vi.fn((effect: Effect.Effect<unknown>) => effect);
      const result = yield* ensureInstallAppStream({
        installId: "install-1",
        teamId: "team-1",
      }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: transaction,
          appInstall: installedApp({ name: "Builds", iconAssetId: icon, iconTransformedAt: null }),
          appStream: {
            findUnique: () => Effect.succeed({ ...STREAM, name: "Builds" }),
            upsert,
            update,
          },
        } as never),
      );

      expect(transaction).toHaveBeenCalledOnce();
      expect(upsert).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith({
        where: WHERE,
        data: { name: "Builds", avatarKey: icon, avatarTransformedAt: null },
        select: expect.any(Object),
      });
      expect(result).toEqual(updated);
    }),
  );

  it.effect("carries a rendered app icon into a replaced stream avatar", () =>
    Effect.gen(function* () {
      const icon = "appIcons/app-1/rendered.png";
      const update = vi.fn(() => Effect.succeed({ ...STREAM, avatarKey: icon }));
      yield* ensureInstallAppStream({ installId: "install-1", teamId: "team-1" }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: installedApp({ name: "Builds", iconAssetId: icon, iconTransformedAt: STAMP }),
          appStream: {
            findUnique: () => Effect.succeed({ ...STREAM, name: "Builds" }),
            upsert: vi.fn(),
            update,
          },
        } as never),
      );

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { name: "Builds", avatarKey: icon, avatarTransformedAt: STAMP },
        }),
      );
    }),
  );

  it.effect("preserves readiness when only the name changes", () =>
    Effect.gen(function* () {
      const update = vi.fn(() => Effect.succeed(STREAM));
      yield* ensureInstallAppStream({ installId: "install-1", teamId: "team-1" }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: installedApp({
            name: "Builds v2",
            iconAssetId: STREAM.avatarKey,
            iconTransformedAt: STAMP,
          }),
          appStream: {
            findUnique: () => Effect.succeed({ ...STREAM, name: "Builds" }),
            upsert: vi.fn(),
            update,
          },
        } as never),
      );

      expect(update).toHaveBeenCalledWith({
        where: WHERE,
        data: { name: "Builds v2" },
        select: expect.any(Object),
      });
    }),
  );

  it.effect("writes nothing when the name and icon are unchanged", () =>
    Effect.gen(function* () {
      const update = vi.fn();
      const upsert = vi.fn();
      const result = yield* ensureInstallAppStream({
        installId: "install-1",
        teamId: "team-1",
      }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: installedApp({
            name: "Builds",
            iconAssetId: STREAM.avatarKey,
            iconTransformedAt: STAMP,
          }),
          appStream: {
            findUnique: () => Effect.succeed({ ...STREAM, name: "Builds" }),
            upsert,
            update,
          },
        } as never),
      );

      expect(update).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      expect(result).toEqual(STREAM);
    }),
  );

  it.effect("creates the stream with the app's identity and icon readiness when none exists", () =>
    Effect.gen(function* () {
      const upsert = vi.fn(() => Effect.succeed(STREAM));
      yield* ensureInstallAppStream({ installId: "install-1", teamId: "team-1" }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: installedApp({
            name: "Builds",
            iconAssetId: STREAM.avatarKey,
            iconTransformedAt: STAMP,
          }),
          appStream: { findUnique: () => Effect.succeed(null), upsert, update: vi.fn() },
        } as never),
      );

      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: WHERE,
          create: {
            teamId: "team-1",
            appInstallId: "install-1",
            createdByMemberId: "member-1",
            name: "Builds",
            avatarKey: STREAM.avatarKey,
            avatarTransformedAt: STAMP,
          },
        }),
      );
    }),
  );
});
