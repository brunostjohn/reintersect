import { HttpServerResponse } from "@effect/platform";
import { ACTOR_IDENTITY_SELECT, type ActorIdentityRow, PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import {
  cdnPrefixesForStage,
  entityVariantKey,
  type ImageVariantFormat,
  planVariants,
  selectVariant,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { resolveActorAvatarUrl, S3Service } from "@reintersect/effect/services";
import {
  ActorAvatar,
  actorIdentity,
  hasActorIdentitySource,
  verifyAvatarKey,
} from "@reintersect/effect/utils";
import { Array, Config, Duration, Effect, Option, pipe, Record, String } from "effect";
import { DbError } from "#errors/index";

export const CONNECT_AVATAR_WIDTH = 128;

export const CONNECT_AVATAR_DEFAULT_FORMAT = "webp" satisfies ImageVariantFormat;

export const CONNECT_AVATAR_CACHE_CONTROL = `public, max-age=${Duration.toSeconds(Duration.days(7))}, immutable`;

const IMAGE_CONTENT_TYPES: Record.ReadonlyRecord<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const avatarNotFound = () => new NotFoundError({ message: "Avatar not found" });

const contentTypeForKey = (key: string) =>
  pipe(
    String.split(key, "."),
    Array.last,
    Option.flatMap((extension) => Record.get(IMAGE_CONTENT_TYPES, String.toLowerCase(extension))),
    Option.getOrElse(() => "application/octet-stream"),
  );

const candidateNonces = Effect.fn("connect.avatarNonces")(function* (actor: ActorIdentityRow) {
  const db = yield* PrismaService;

  const peerFilters = Array.getSomes([
    Option.map(Option.fromNullable(actor.member), ({ id }) => ({
      team: { teamMembers: { some: { memberId: id } } },
    })),
    Option.map(Option.fromNullable(actor.sourcePeer), ({ id }) => ({ id })),
  ]);

  const secrets = yield* db.teamConnectionSecret
    .findMany({
      where: { connection: { peers: { some: { OR: peerFilters } } } },
      select: { linkNonce: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the connection secrets" })));

  return Array.map(secrets, ({ linkNonce }) => linkNonce);
});

const redirectTo = (url: string) => HttpServerResponse.redirect(url, { status: 302 });

interface AvatarVariantKeyOptions {
  readonly originalKey: string;
  readonly format: ImageVariantFormat;
}

const avatarVariantKey = ({ originalKey, format }: AvatarVariantKeyOptions) =>
  Option.map(
    selectVariant({
      plan: planVariants({ context: "avatar" }),
      width: CONNECT_AVATAR_WIDTH,
      format,
    }),
    (variant) => entityVariantKey({ originalKey, width: variant.width, format: variant.format }),
  );

interface StreamStoredAvatarOptions {
  readonly key: string;
  readonly transformed: boolean;
  readonly format: ImageVariantFormat;
}

const streamStoredAvatar = Effect.fn("connect.streamStoredAvatar")(function* ({
  key,
  transformed,
  format,
}: StreamStoredAvatarOptions) {
  const { readFile } = yield* S3Service;

  const appStage = yield* Config.string("APP_STAGE").pipe(
    Config.withDefault("development"),
    Effect.orDie,
  );

  const originalKey = stripKnownCdnPrefixes(key, cdnPrefixesForStage(appStage));

  if (Option.isNone(originalKey)) return redirectTo(key);

  const objectKey = transformed
    ? yield* Effect.orElseFail(
        avatarVariantKey({ originalKey: originalKey.value, format }),
        avatarNotFound,
      )
    : originalKey.value;

  const bytes = yield* readFile({ bucket: "apollo", key: objectKey }).pipe(
    Effect.catchIf(
      (error) => error.cause._tag === "MissingObjectCause",
      () => Effect.fail(avatarNotFound()),
    ),
  );

  return HttpServerResponse.uint8Array(bytes, {
    contentType: contentTypeForKey(objectKey),
    headers: { "Cache-Control": transformed ? CONNECT_AVATAR_CACHE_CONTROL : "no-store" },
  });
});

export interface ResolveConnectAvatarOptions {
  readonly actorId: string;
  readonly key: string;
  readonly format?: ImageVariantFormat | undefined;
}

export const resolveConnectAvatar = Effect.fn("connect.resolveAvatar")(function* ({
  actorId,
  key,
  format = CONNECT_AVATAR_DEFAULT_FORMAT,
}: ResolveConnectAvatarOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("connect.actor_id", actorId);

  const actor = yield* db.actor
    .findUnique({ where: { id: actorId }, select: ACTOR_IDENTITY_SELECT })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the actor" })),
      Effect.flatMap((row) =>
        pipe(
          Option.fromNullable(row),
          Option.filter(hasActorIdentitySource),
          Effect.orElseFail(avatarNotFound),
        ),
      ),
    );

  const nonces = yield* candidateNonces(actor);

  if (!Array.some(nonces, (nonce) => verifyAvatarKey({ nonce, actorId: actor.id, key }))) {
    return yield* avatarNotFound();
  }

  const avatar = yield* Effect.orElseFail(actorIdentity(actor).avatar, avatarNotFound);

  return yield* ActorAvatar.$match(avatar, {
    StorageKey: ({ key: storedKey }) =>
      streamStoredAvatar({
        key: storedKey,
        transformed:
          actor.member?.user?.imageTransformedAt != null ||
          actor.appStream?.avatarTransformedAt != null,
        format,
      }),
    Url: ({ url }) => Effect.succeed(redirectTo(url)),
    Toolkit: () =>
      resolveActorAvatarUrl({ avatar: Option.some(avatar), cdn: "apollo" }).pipe(
        Effect.flatMap(Effect.orElseFail(avatarNotFound)),
        Effect.map(redirectTo),
      ),
  });
});
