import type { AvatarDownload, AvatarPerson } from "#chatImport/images/types";
import { PrismaService } from "@reintersect/database";
import { S3Service, uploadProfileImageBytes } from "@reintersect/effect/services";
import { Array, Effect, Either, Option } from "effect";
import { CHAT_IMPORT_AVATAR_CONCURRENCY } from "#chatImport/constants";

interface RehostAvatarOptions<E, R> {
  readonly importId: string;
  readonly person: AvatarPerson;
  readonly download: AvatarDownload<E, R>;
}

const rehostAvatar = Effect.fn("chatImport.importAvatar")(function* <E, R>({
  importId,
  person,
  download,
}: RehostAvatarOptions<E, R>) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const skip = (reason: string) =>
    Effect.logDebug("Skipped an imported profile picture", {
      importId,
      personId: person.id,
      reason,
    }).pipe(Effect.as(false));
  const image = yield* download;

  if (Either.isLeft(image)) return yield* skip(image.left);

  return yield* Effect.gen(function* () {
    const avatarKey = yield* uploadProfileImageBytes({
      ...image.right,
      prefix: `chatImports/${importId}/avatars/${person.id}`,
    });
    const avatarUrl = yield* s3.getFile({ key: avatarKey, cdn: "apollo" });

    const { count } = yield* db.chatImportPerson.updateMany({
      where: { id: person.id, avatarKey: null },
      data: { avatarKey, avatarUrl },
    });

    yield* Option.match(Option.fromNullable(person.actorId), {
      onNone: () => Effect.void,
      onSome: (actorId) => db.actor.update({ where: { id: actorId }, data: { avatarUrl } }),
    }).pipe(Effect.when(() => count > 0));

    return count > 0;
  }).pipe(
    Effect.catchTags({
      BadRequestError: () => skip("unsupportedType"),
      S3Error: () => skip("storageUnavailable"),
    }),
  );
});

interface RehostAvatarsOptions<E, R> {
  readonly importId: string;
  readonly download: (person: AvatarPerson) => AvatarDownload<E, R>;
}

export const rehostAvatars = Effect.fn("chatImport.importAvatars")(function* <E, R>({
  importId,
  download,
}: RehostAvatarsOptions<E, R>) {
  const db = yield* PrismaService;

  const imported = yield* db.chatImport
    .findFirst({
      where: { id: importId, status: { in: ["active", "completed"] } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(imported)) return 0;

  const people = yield* db.chatImportPerson.findMany({
    where: { importId, isBot: false, isDeleted: false, avatarKey: null, avatarUrl: { not: null } },
    select: { id: true, avatarUrl: true, actorId: true },
    orderBy: { id: "asc" },
  });
  const results = yield* Effect.forEach(
    Array.filterMap(people, ({ avatarUrl, ...person }) =>
      Option.map(Option.fromNullable(avatarUrl), (url) => ({ ...person, avatarUrl: url })),
    ),
    (person) => rehostAvatar({ importId, person, download: download(person) }),
    { concurrency: CHAT_IMPORT_AVATAR_CONCURRENCY },
  );
  const uploaded = Array.filter(results, Boolean).length;

  yield* Effect.annotateCurrentSpan({
    "slack_import.avatar_candidates": people.length,
    "slack_import.avatars_uploaded": uploaded,
  });
  yield* db.chatImport
    .update({ where: { id: importId }, data: { avatarsImported: { increment: uploaded } } })
    .pipe(Effect.when(() => uploaded > 0));

  return uploaded;
});
