import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";

const INSTALL_STREAM_SELECT = {
  id: true,
  teamId: true,
  revokedAt: true,
  avatarKey: true,
  avatarUrl: true,
  avatarToolkitSlug: true,
  delivery: true,
  team: { select: { slug: true, orgId: true } },
  createdByMember: { select: { id: true, userId: true } },
} as const;

export interface InstallAppStreamOptions {
  readonly installId: string;
  readonly teamId: string;
}

export const ensureInstallAppStream = Effect.fn("appStreams.ensureInstallStream")(function* ({
  installId,
  teamId,
}: InstallAppStreamOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const transaction = yield* PrismaService;

      const install = yield* transaction.appInstall
        .findUnique({
          where: { id: installId },
          select: {
            installedByMemberId: true,
            app: { select: { name: true, iconAssetId: true, iconTransformedAt: true } },
          },
        })
        .pipe(Effect.andThen(Option.fromNullable));
      const identity = { name: install.app.name, avatarKey: install.app.iconAssetId };
      const avatarTransformedAt = install.app.iconTransformedAt;
      const stream = yield* transaction.appStream.upsert({
        where: { teamId_appInstallId: { teamId, appInstallId: installId } },
        create: {
          teamId,
          appInstallId: installId,
          createdByMemberId: install.installedByMemberId,
          ...identity,
          avatarTransformedAt,
        },
        update: { name: identity.name },
        select: INSTALL_STREAM_SELECT,
      });

      if (stream.avatarKey === identity.avatarKey) return stream;

      return yield* transaction.appStream.update({
        where: { id: stream.id },
        data: { avatarKey: identity.avatarKey, avatarTransformedAt },
        select: INSTALL_STREAM_SELECT,
      });
    }),
  );
});

export interface RevokeInstallAppStreamsOptions {
  readonly installId: string;
  readonly teamId?: string;
}

export const revokeInstallAppStreams = Effect.fn("appStreams.revokeInstallStreams")(function* ({
  installId,
  teamId,
}: RevokeInstallAppStreamsOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const revokedAt = new Date(yield* Clock.currentTimeMillis);
  const revoked = yield* db.appStream.updateManyAndReturn({
    where: { appInstallId: installId, teamId, revokedAt: null },
    data: { revokedAt },
    select: { id: true },
  });

  yield* Effect.forEach(
    revoked,
    ({ id }) =>
      schedule("remove-notifications", {
        payload: { deleteKey: NotificationKeys.appStream(id) },
        idempotencyKey: id,
      }).pipe(
        logAndIgnoreFailure({
          label: "Could not schedule removing a revoked app stream's notifications",
          context: { streamId: id },
        }),
      ),
    { discard: true },
  );
});
