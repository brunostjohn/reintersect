import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsService, requireRasterImageType, S3Service } from "@reintersect/effect/services";
import {
  AppStreamSigningSecret,
  appStreamHookPath,
  appStreamToken,
  backendUrl,
  newAppStreamNonce,
} from "@reintersect/effect/utils";
import { Clock, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { AppStreamNotFoundError, AppStreamRevokedError } from "#appStreams/errors";
import { DbError } from "#errors/index";
import { scheduleImageTransform } from "#imageTransforms";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";

interface AppStreamPath {
  readonly slug: string;
  readonly id: string;
}

interface AppStreamUrlOptions {
  readonly id: string;
  readonly nonce: string;
}

const dbError = (message: string) => () => new DbError({ message });

const appStreamUrl = Effect.fn("appStreams.url")(function* ({ id, nonce }: AppStreamUrlOptions) {
  const secret = yield* Effect.orDie(AppStreamSigningSecret);

  const token = appStreamToken({ secret, streamId: id, nonce });

  return `${backendUrl}${appStreamHookPath(id, token)}`;
});

const findAdminCircle = Effect.fn("appStreams.findAdminCircle")(function* (slug: string) {
  const { member, org } = yield* CurrentPaid;
  const db = yield* PrismaService;

  return yield* db.team
    .findFirst({
      where: {
        slug,
        orgId: org.id,
        teamMembers: {
          some: { memberId: member.id, disabled: false, role: { in: ["owner", "admin"] } },
        },
      },
      select: { id: true, slug: true },
    })
    .pipe(
      Effect.mapError(dbError("Failed to find circle")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new NotFoundError({ message: "Circle not found" }),
      ),
    );
});

const findActiveAppStream = Effect.fn("appStreams.findActive")(function* ({
  slug,
  id,
}: AppStreamPath) {
  const db = yield* PrismaService;

  const team = yield* findAdminCircle(slug);
  const stream = yield* db.appStream
    .findFirst({
      where: { id, teamId: team.id, appInstallId: null },
      select: {
        id: true,
        avatarKey: true,
        revokedAt: true,
        secret: { select: { nonce: true } },
      },
    })
    .pipe(
      Effect.mapError(dbError("Failed to find app stream")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => new AppStreamNotFoundError()),
      Effect.filterOrFail(
        (candidate) => candidate.revokedAt === null,
        () => new AppStreamRevokedError(),
      ),
    );

  yield* Effect.annotateCurrentSpan({ "appStream.id": stream.id, "team.id": team.id });

  return { team, stream };
});

export const AppStreamApiLive = HttpApiBuilder.group(Api, "AppStreams", (handlers) =>
  handlers
    .handle(
      "createAppStream",
      Effect.fn("appStreams.create")(function* ({ path: { slug }, payload }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const analytics = yield* AnalyticsService;

        const team = yield* findAdminCircle(slug);
        const nonce = yield* newAppStreamNonce;
        const stream = yield* db.appStream
          .create({
            data: {
              id: createId(),
              teamId: team.id,
              name: payload.name,
              delivery: payload.delivery,
              avatarUrl: payload.avatarUrl,
              avatarToolkitSlug: payload.avatarToolkitSlug,
              createdByMemberId: member.id,
              secret: { create: { nonce } },
            },
            select: { id: true },
          })
          .pipe(Effect.mapError(dbError("Failed to create app stream")));
        const url = yield* appStreamUrl({ id: stream.id, nonce });

        yield* Effect.annotateCurrentSpan({ "appStream.id": stream.id, "team.id": team.id });
        yield* analytics
          .sessionFromAuth({ user, member, org }, { circleId: team.id })
          .capture("app_stream_created", {
            stream_id: stream.id,
            delivery: payload.delivery,
          });

        return { id: stream.id, url };
      }),
    )
    .handle(
      "getAppStreamUrl",
      Effect.fn("appStreams.getUrl")(function* ({ path }) {
        const { stream } = yield* findActiveAppStream(path);

        const secret = yield* Effect.orDie(Option.fromNullable(stream.secret));
        const url = yield* appStreamUrl({ id: stream.id, nonce: secret.nonce });

        return { url };
      }),
    )
    .handle(
      "rotateAppStreamSecret",
      Effect.fn("appStreams.rotate")(function* ({ path }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const analytics = yield* AnalyticsService;

        const { team, stream } = yield* findActiveAppStream(path);
        const nonce = yield* newAppStreamNonce;
        const now = yield* Clock.currentTimeMillis;
        const rotated = yield* db.appStreamSecret
          .updateMany({
            where: { appStreamId: stream.id, appStream: { is: { revokedAt: null } } },
            data: { nonce, rotatedAt: new Date(now) },
          })
          .pipe(Effect.mapError(dbError("Failed to rotate app stream secret")));

        if (rotated.count === 0) return yield* new AppStreamRevokedError();

        const url = yield* appStreamUrl({ id: stream.id, nonce });

        yield* analytics
          .sessionFromAuth({ user, member, org }, { circleId: team.id })
          .capture("app_stream_secret_rotated", { stream_id: stream.id });

        return { url };
      }),
    )
    .handle(
      "uploadAppStreamAvatar",
      Effect.fn("appStreams.uploadAvatar")(function* ({ path, payload: { avatar } }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const { uploadFile } = yield* S3Service;
        const analytics = yield* AnalyticsService;

        const { team, stream } = yield* findActiveAppStream(path);
        const contentType = yield* requireRasterImageType(avatar.contentType);
        const avatarKey = `${team.id}/app-stream/${stream.id}/${createId()}.${contentType.split("/")[1]}`;
        const file = yield* fs
          .readFile(avatar.path)
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

        yield* uploadFile({
          key: avatarKey,
          file,
          bucket: "apollo",
          contentType,
        });
        yield* db.appStream
          .update({ where: { id: stream.id }, data: { avatarKey, avatarTransformedAt: null } })
          .pipe(Effect.mapError(dbError("Failed to update app stream avatar")));

        yield* scheduleImageTransform(
          { _tag: "app-stream", id: stream.id, previousImageKey: stream.avatarKey ?? undefined },
          avatarKey,
        );

        yield* analytics
          .sessionFromAuth({ user, member, org }, { circleId: team.id })
          .capture("app_stream_updated", { stream_id: stream.id, setting: "avatar" });

        return { avatarKey };
      }),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));
