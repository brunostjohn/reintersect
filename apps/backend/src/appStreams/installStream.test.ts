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

describe("installed app avatar readiness", () => {
  it.effect("replaces the icon and copies the app icon's readiness in the same transaction", () =>
    Effect.gen(function* () {
      const icon = "appIcons/app-1/new.png";
      const updated = { ...STREAM, avatarKey: icon, avatarTransformedAt: null };
      const update = vi.fn(() => Effect.succeed(updated));
      const transaction = vi.fn((effect: Effect.Effect<unknown>) => effect);
      const upsert = vi.fn(() => Effect.succeed(STREAM));
      const result = yield* ensureInstallAppStream({
        installId: "install-1",
        teamId: "team-1",
      }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: transaction,
          appInstall: {
            findUnique: () =>
              Effect.succeed({
                installedByMemberId: "member-1",
                app: { name: "Builds", iconAssetId: icon, iconTransformedAt: null },
              }),
          },
          appStream: { upsert, update },
        } as never),
      );

      expect(transaction).toHaveBeenCalledOnce();
      expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { name: "Builds" } }));
      expect(update).toHaveBeenCalledWith({
        where: { id: STREAM.id },
        data: { avatarKey: icon, avatarTransformedAt: null },
        select: expect.any(Object),
      });
      expect(result).toEqual(updated);
    }),
  );

  it.effect("preserves readiness when the icon key is unchanged", () =>
    Effect.gen(function* () {
      const update = vi.fn();
      const result = yield* ensureInstallAppStream({
        installId: "install-1",
        teamId: "team-1",
      }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: {
            findUnique: () =>
              Effect.succeed({
                installedByMemberId: "member-1",
                app: { name: "Builds", iconAssetId: STREAM.avatarKey, iconTransformedAt: STAMP },
              }),
          },
          appStream: { upsert: () => Effect.succeed(STREAM), update },
        } as never),
      );

      expect(update).not.toHaveBeenCalled();
      expect(result).toEqual(STREAM);
    }),
  );

  it.effect("carries a rendered app icon into a new or replaced stream avatar", () =>
    Effect.gen(function* () {
      const icon = "appIcons/app-1/rendered.png";
      const update = vi.fn(() => Effect.succeed({ ...STREAM, avatarKey: icon }));
      const upsert = vi.fn(() => Effect.succeed(STREAM));

      yield* ensureInstallAppStream({ installId: "install-1", teamId: "team-1" }).pipe(
        Effect.provideService(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          appInstall: {
            findUnique: () =>
              Effect.succeed({
                installedByMemberId: "member-1",
                app: { name: "Builds", iconAssetId: icon, iconTransformedAt: STAMP },
              }),
          },
          appStream: { upsert, update },
        } as never),
      );

      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ avatarKey: icon, avatarTransformedAt: STAMP }),
        }),
      );
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { avatarKey: icon, avatarTransformedAt: STAMP } }),
      );
    }),
  );
});
